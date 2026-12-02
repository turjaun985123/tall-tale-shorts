// v7.2 regression tests for expressive ToonLook fields, seated/kneeling shorts cuffs,
// progressive fractional tears, CharacterDef validation, lookSignature, and loop:false captions.
import { recordingCtx, streamOf, hashOf } from '../face-table/face-fixtures.mjs';

const { buildCaptions } = await import('../../template/src/core/captions.ts');
const { T } = await import('../../template/src/core/timing.ts');
const { validateCharacterDef } = await import('../../template/src/core/characters.ts');
const { lookSignature } = await import('../../template/src/core/cast.ts');
const { drawToon } = await import('../../template/src/core/toon.ts');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };

// 1. shorts cuffs appear ONLY while standing/walking, never when sitting or kneeling
const countRoundRects = (look, state) => {
  const calls = [];
  drawToon(recordingCtx(calls), look, state);
  return calls.filter(([op]) => op === 'roundRect').length;
};
ok(countRoundRects({ shorts: true }, { legs: 'stand' }) >= 2, 'standing shorts render both leg cuffs');
ok(countRoundRects({ shorts: true }, { legs: 'sit', sitOn: 0.45 }) === 0, 'seated shorts suppress leg cuffs (no floating boxes)');
ok(countRoundRects({ shorts: true }, { legs: 'kneel' }) === 0, 'kneeling shorts suppress leg cuffs');

// 2. progressive fractional tears render distinct intermediate states
const t0 = hashOf({}, { mood: 'worried', tears: 0.1 });
const t1 = hashOf({}, { mood: 'worried', tears: 0.5 });
const t2 = hashOf({}, { mood: 'worried', tears: 0.9 });
ok(t0 !== t1 && t1 !== t2, 'fractional tears progress smoothly across 0.1 -> 0.5 -> 0.9');

// 3. opt-in visual styling fields alter draw stream cleanly & validate via CharacterDef
for (const patch of [
  { eyeCol: '#4E311E' },
  { eyeStyle: 'expressive', eyeCol: '#4E311E' },
  { eyeStyle: 'large', eyeCol: '#4E311E' },
  { hairStyle: 'messy', hairCol: '#1B1718' },
  { hairStyle: 'tiedBack', hat: 'bun', hairCol: '#1E191A' },
  { hairStyle: 'shoulder', hairCol: '#211B1A' },
  { hairStyle: 'crop', hairCol: '#C6C3BC' },
  { dress: true },
  { softTired: true },
]) {
  const hBase = hashOf({}, { mood: 'tired' });
  const hPatch = hashOf(patch, { mood: 'tired' });
  ok(hBase !== hPatch, `look patch ${JSON.stringify(patch)} modifies painter output`);
  const errs = validateCharacterDef({
    id: 'test_v72', name: 'Test', since: '7.2', capabilities: [], look: patch,
  });
  ok(errs.length === 0, `validateCharacterDef accepts ${JSON.stringify(patch)} (got ${errs.join('; ')})`);
  ok(lookSignature(patch) !== lookSignature({}), `lookSignature distinguishes ${JSON.stringify(patch)}`);
}
const badStyle = validateCharacterDef({
  id: 'bad_v72', name: 'Bad', since: '7.2', capabilities: [], look: { eyeStyle: 'giant' },
});
ok(badStyle.some((e) => e.includes('eyeStyle')), 'invalid eyeStyle rejected by validateCharacterDef');

// 4. loop:false ends the final caption cleanly at lineEnd + 0.35 instead of holding until T.dur
T.dur = 12.0;
T.lines = [{ i: 0, text: 'Short final line.', start: 1.0, end: 3.0 }];
T.words = [
  { w: 'Short', line: 0, s: 1.0, e: 1.4 },
  { w: 'final', line: 0, s: 1.4, e: 2.0 },
  { w: 'line.', line: 0, s: 2.0, e: 3.0 },
];
const loopCaps = buildCaptions({ loop: true, lines: [{ text: 'Short final line.', caps: 'Short final line.' }] });
const nonLoopCaps = buildCaptions({ loop: false, lines: [{ text: 'Short final line.', caps: 'Short final line.' }] });
ok(loopCaps[0].e === 12.0, `loop:true final caption holds to T.dur (${loopCaps[0].e})`);
ok(Math.abs(nonLoopCaps[0].e - 3.35) < 1e-6, `loop:false final caption clears at lineEnd+0.35 (${nonLoopCaps[0].e})`);

console.log(`upgrades.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
