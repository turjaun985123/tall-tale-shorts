// V6 Agent 24 — dialogue.ts unit tests (bun, no captures).
//
// Run:  bun tests/24/dialogue.test.mjs        (from the skill root)
//
// Hand-computed expectations (worked from the letter tables, not the code):
//  · "pop": units p(0.7) o(1.6) p(0.7), total 3.0 -> segments [0,.2333] close,
//    [.2333,.7667] open 0.85, [.7667,1] close. In the fixture "Pop" spans
//    1.00-1.30, so closures live at t in [1.00,1.07] and [1.23,1.30]: the
//    mouth must be EXACTLY shut at 1.02 and 1.25, and wide near 1.10.
//  · "awe": the aw DIGRAPH (glide 1.0->0.85, 1.7) + e(1.6), total 3.3 ->
//    [0,.2576] glide 1.0, [.2576,.5152] glide 0.85, [.5152,1] open 0.62.
//    No closures anywhere.
//  · "you": y-initial is a carry (1.0), then the ou glide (1.7) -> [0,.3704]
//    carry 0.34, [.3704,.6852] glide 0.95, [.6852,1] glide 0.68.
//  · "shout": sh(1.0) ou(1.7) t(1.0), total 3.7 -> narrow [0,.2703] at 0.28,
//    glides [.2703,.5] 0.95 / [.5,.7297] 0.68, carry [.7297,1].
//  · fixture phrase ends (gap >= 0.35 or line change): [2, 4, 7, 8].
//  · fixture breaths: leading (t .12, dur .83), after word 2 (1.92, .33),
//    after word 4 (3.52, .43), after word 7 (5.55, .25 — the comma lowers
//    the bar to the 0.3 punct gap). Four events, no others.
//  · listener nod: phrase ends of line 0 at e=1.80 and e=3.40 -> nod peaks
//    at end + nodDelay (0.1) = 1.90 / 3.50, inside the 0.15 s window.
import { readFileSync } from 'node:fs';
import {
  analyzeWord, visemeTrack, phraseEnds, pauseBeats, breathTrack,
  emphasisTrack, listenerTrack, NARROW_OPEN,
} from '../../template/src/core/dialogue.ts';
import { talkTrack } from '../../template/src/core/motion.ts';

const WORDS = JSON.parse(readFileSync(new URL('./fixture_words.json', import.meta.url), 'utf8'));
const LINE0 = WORDS.filter((w) => w.line === 0);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL', msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg} — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b, eps, msg) => ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${msg} — got ${a}, want ${b} ±${eps}`);
const segEq = (segs, want, msg) => {
  eq(segs.length, want.length, `${msg}: segment count`);
  want.forEach((w, i) => {
    if (!segs[i]) return;
    near(segs[i].f0, w[0], 1e-3, `${msg}: seg${i} f0`);
    near(segs[i].f1, w[1], 1e-3, `${msg}: seg${i} f1`);
    eq(segs[i].cls, w[2], `${msg}: seg${i} cls`);
    near(segs[i].open, w[3], 1e-9, `${msg}: seg${i} open`);
  });
};

// ── 1 · analyzeWord: the letter-class tables ───────────────────────────────
{
  segEq(analyzeWord('pop'), [[0, 0.2333, 'close', 0], [0.2333, 0.7667, 'open', 0.85], [0.7667, 1, 'close', 0]], 'pop');
  segEq(analyzeWord('awe'), [[0, 0.2576, 'glide', 1.0], [0.2576, 0.5152, 'glide', 0.85], [0.5152, 1, 'open', 0.62]], 'awe');
  segEq(analyzeWord('you'), [[0, 0.3704, 'carry', 0.34], [0.3704, 0.6852, 'glide', 0.95], [0.6852, 1, 'glide', 0.68]], 'you');
  segEq(analyzeWord('shout'), [[0, 0.2703, 'narrow', 0.28], [0.2703, 0.5, 'glide', 0.95], [0.5, 0.7297, 'glide', 0.68], [0.7297, 1, 'carry', 0.34]], 'shout');
  eq(analyzeWord('1914').length, 0, 'digits have no letters -> no shape (fallback, not invention)');
  eq(analyzeWord('').length, 0, 'empty word -> no segments');
  const dont = analyzeWord("don't");
  eq(dont.length, 4, "don't: the apostrophe is not a letter (d,o,n,t)");
  near(dont[0].f0, 0, 1e-9, "don't starts at 0");
  near(dont[dont.length - 1].f1, 1, 1e-9, "don't ends at 1");
  const input = 'PoP!';
  analyzeWord(input);
  eq(input, 'PoP!', 'analyzeWord never modifies its input string');
  // every word in the fixture classifies and tiles [0,1] contiguously
  for (const w of WORDS) {
    const segs = analyzeWord(w.w);
    ok(segs.length > 0, `${w.w}: classified`);
    near(segs[0].f0, 0, 1e-9, `${w.w}: tiles from 0`);
    near(segs[segs.length - 1].f1, 1, 1e-9, `${w.w}: tiles to 1`);
    for (let i = 1; i < segs.length; i++) near(segs[i].f0, segs[i - 1].f1, 1e-9, `${w.w}: seg${i} contiguous`);
  }
}

// ── 2 · visemeTrack: closures snap, vowels open, fricatives stay narrow ────
{
  const vis = visemeTrack(WORDS);
  eq(vis(1.02).talk, 0, 'CLOSURE: mouth exactly shut inside the first p of "Pop" (t=1.02)');
  eq(vis(1.25).talk, 0, 'CLOSURE: mouth exactly shut inside the final p of "Pop" (t=1.25)');
  eq(vis(4.02).talk, 0, 'CLOSURE: mouth exactly shut on the m of "Mama" (t=4.02)');
  ok(vis(1.15).talk >= 0.45, `vowel opens wide mid-"Pop" (t=1.15) — got ${vis(1.15).talk}`);
  ok(vis(1.10).talk >= 0.6, `the o peaks right after the release from p (t=1.10) — got ${vis(1.10).talk}`);
  // fricative cap: the f span of "sassafras" is f in [0.574, 0.667] of
  // 2.30-3.00 -> t in [2.702, 2.767]; sample its first half densely.
  let fMax = 0;
  for (let t = 2.705; t <= 2.735; t += 0.005) fMax = Math.max(fMax, vis(t).talk);
  ok(fMax <= NARROW_OPEN + 1e-9, `FRICATIVE: talk stays at/under the narrow cap in the f span — max ${fMax}`);
  ok(fMax > 0.1, `fricative span is narrow, not shut — max ${fMax}`);
  let wordMax = 0;
  for (let t = 2.3; t <= 3.0; t += 0.01) wordMax = Math.max(wordMax, vis(t).talk);
  ok(wordMax >= 0.5, `the a vowels of "sassafras" open wide — max ${wordMax}`);
  // "awe" has no closures: mid-word the mouth is clearly open
  ok(vis(6.05).talk > 0.3, `mid-"awe" is open (no closure letters) — got ${vis(6.05).talk}`);
  // silence outside words and in the long gap
  eq(vis(0.5).talk, 0, 'shut before the first word');
  eq(vis(3.7).talk, 0, 'shut in the inter-line gap');
  eq(vis(9).talk, 0, 'shut after the last word');
  // line filter: line 1's track is silent during line 0's wide vowel
  const visL1 = visemeTrack(WORDS, { line: 1 });
  eq(visL1(2.6).talk, 0, 'line filter: line-1 track silent during line 0');
  ok(visL1(4.12).talk > 0, 'line filter: line-1 track speaks during line 1 (the a of "Mama")');
  eq(visL1(4.2).talk, 0, 'line filter: …and shuts on the second m of "Mama" (t=4.20 is inside it)');
  // letterless words fall back to talkTrack verbatim
  const num = [{ w: '1914', s: 8, e: 8.4, line: 0 }];
  const visNum = visemeTrack(num);
  for (const t of [8.05, 8.15, 8.22, 8.31]) {
    near(visNum(t).talk, talkTrack(num, t, { gain: 0.85 }), 1e-9, `letterless word = talkTrack at ${t}`);
  }
  // quantisation: output lives on the 0.05 grid by default
  for (let t = 1; t <= 6.25; t += 0.037) {
    const v = vis(t).talk;
    near(v * 20, Math.round(v * 20), 1e-9, `talk on the 0.05 grid at ${t}`);
    ok(v >= 0 && v <= 0.85, `talk in gain range at ${t}`);
  }
}

// ── 3 · phraseEnds + pauseBeats + breathTrack ──────────────────────────────
{
  eq(JSON.stringify(phraseEnds(WORDS)), JSON.stringify([2, 4, 7, 8]), 'phrase ends: gap rule + line change + last word');
  eq(JSON.stringify(phraseEnds(LINE0)), JSON.stringify([2, 4]), 'phrase ends within line 0');
  eq(JSON.stringify(phraseEnds([])), JSON.stringify([]), 'phrase ends of nothing');
  const evs = pauseBeats(WORDS);
  eq(evs.length, 4, 'four breaths in the fixture (leading + 3 gaps)');
  const want = [[-1, 0.12, 0.83], [2, 1.92, 0.33], [4, 3.52, 0.43], [7, 5.55, 0.25]];
  want.forEach(([after, t, dur], i) => {
    eq(evs[i].after, after, `breath ${i}: after word ${after}`);
    near(evs[i].t, t, 1e-9, `breath ${i}: starts at ${t}`);
    near(evs[i].dur, dur, 1e-9, `breath ${i}: lasts ${dur}`);
    eq(evs[i].kind, 'breath', `breath ${i}: kind`);
  });
  eq(pauseBeats(WORDS, { minGap: 0.7 }).length, 3, 'min-gap 0.7: leading + the two PUNCTUATED gaps (song! / softly,) survive on the punct rule');
  eq(pauseBeats(WORDS, { minGap: 0.7, punctGap: 0.7 }).length, 1, 'both thresholds at 0.7 keep only the leading breath');
  const breath = breathTrack(evs);
  near(breath(0.12 + 0.83 / 2).headTilt, -1.1, 1e-9, 'breath peak: head lifts by rise (1.1) at the midpoint');
  near(breath(0.12 + 0.83 / 2).squash, 0.008, 1e-9, 'breath peak: chest swell 0.008');
  eq(JSON.stringify(breath(2.6)), JSON.stringify({}), 'breathTrack is sparse outside events');
}

// ── 4 · emphasisTrack: the beat lands on the chosen word ───────────────────
{
  const bare = emphasisTrack(WORDS, [3]); // "sassafras", 2.30-3.00
  near(bare(2.37).headTilt, 2.6, 1e-9, 'head beat peaks at onset + 0.07 (2.37) at headDip 2.6');
  near(bare(2.37).squash, -0.022, 1e-9, 'squash dip lands with the beat');
  eq(bare(2.5).headTilt > 0, true, 'beat still active inside the chosen word interval');
  eq(JSON.stringify(bare(2.9)), JSON.stringify({}), 'beat is over before the word ends (window closes at onset + 0.36)');
  eq(JSON.stringify(bare(1.0)), JSON.stringify({}), 'sparse before the beat — layers safely');
  eq(JSON.stringify(emphasisTrack(WORDS, [99, -1])(2.37)), JSON.stringify({}), 'out-of-range indices are ignored, not fatal');
  const brow = emphasisTrack(WORDS, [3], { mood: 'determined' });
  eq(brow(2.37).mood, 'determined', 'brow path holds the speaker mood');
  ok(brow(2.37).blink > 0, 'brow path: the re-assertion mask is active at the beat');
  ok(brow(2.37).headTilt > 2.6, `brow accent SUMS with the head beat — got ${brow(2.37).headTilt}`);
  eq(brow(1.0).headTilt, 0, 'brow path: no accent before the relax dip');
  const noBrow = emphasisTrack(WORDS, [3], { mood: 'determined', brow: false });
  eq(noBrow(2.37).mood, undefined, 'brow:false -> head beat only, no mood writes');
  near(noBrow(2.37).headTilt, 2.6, 1e-9, 'brow:false keeps the pure head beat');
}

// ── 5 · listenerTrack: gaze, phrase-end blinks, nods in the window ─────────
{
  const lis = listenerTrack(LINE0, { dir: -1 }); // speaker on the listener's left
  eq(lis(2.5).talk, undefined, 'the listener never talks');
  ok(lis(2.5).look[0] < -0.3, `gaze held toward the speaker (dir -1) — got ${lis(2.5).look[0]}`);
  ok(Math.abs(lis(2.5).look[0]) <= 1 && Math.abs(lis(2.5).look[1]) <= 1, 'look stays in pupil range');
  // nod peak inside [phraseEnd, phraseEnd + 0.15] for BOTH phrase ends
  for (const end of [1.8, 3.4]) {
    let peakT = -1, peakV = -1;
    for (let t = end; t <= end + 0.3; t += 0.005) {
      const v = lis(t).headTilt ?? 0;
      if (v > peakV) { peakV = v; peakT = t; }
    }
    ok(peakT >= end && peakT <= end + 0.15, `NOD: peak lands within 0.15 s after phrase end ${end} — peaked at ${peakT.toFixed(3)}`);
    near(peakV, 1.6, 0.05, `nod peak is nodDeg (1.6) after ${end}`);
    eq(lis(end + 0.1 + 0.13).headTilt ?? 0, 0, `nod is over 0.13 s after its peak (${end})`);
  }
  // blink == 1 exactly ON a phrase end (blinkTrack anchor from face.ts)
  eq(lis(1.8).blink, 1, 'listener blinks exactly on the phrase end (anchor)');
  const lisR = listenerTrack(LINE0, { dir: 1 });
  ok(lisR(2.5).look[0] > 0.3, 'dir +1 mirrors the gaze');
}

// ── 6 · determinism: out-of-order evaluation equals fresh evaluation ──────
{
  const probes = [1.02, 1.15, 2.37, 2.71, 4.02, 5.55, 6.05];
  const tracks = [visemeTrack(WORDS), emphasisTrack(WORDS, [3, 6], { mood: 'happy' }), listenerTrack(LINE0, { dir: -1 }), breathTrack(pauseBeats(WORDS))];
  for (const tr of tracks) {
    const fresh = probes.map((t) => JSON.stringify(tr(t)));
    const shuffled = [...probes].reverse().map((t) => JSON.stringify(tr(t))).reverse();
    eq(JSON.stringify(shuffled), JSON.stringify(fresh), 'determinism: evaluation order does not matter');
    const again = probes.map((t) => JSON.stringify(tr(t)));
    eq(JSON.stringify(again), JSON.stringify(fresh), 'determinism: repeated evaluation is identical');
  }
  // range safety fuzz over the whole fixture span
  const vis = visemeTrack(WORDS);
  for (let t = 0; t <= 6.5; t += 0.013) {
    const v = vis(t).talk;
    ok(Number.isFinite(v) && v >= 0 && v <= 0.85, `talk finite/in-range at ${t.toFixed(2)}`);
  }
}

console.log(`dialogue.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
