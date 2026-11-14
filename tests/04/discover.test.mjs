// tests/04 — discover.py (Agent 04, v6 Phase 5).
// Run: node tests/04/discover.test.mjs
// The acceptance fixture is the p0-04 audit's worked example:
//   "Happy fox running through a forest, stopping suddenly after
//    noticing a butterfly"
// VENDORED POST-MERGE (v6 integration): Agent 04's original blocks 1 + 7
// asserted the PRE-MERGE catalog (v5 index alone = FOUND 2 / PARTIAL 4 /
// MISSING 4, per p0-04/p5-04). The fragments are merged into the index
// now, so the index alone IS the full catalog: blocks 1 + 7 below assert
// the post-merge truth (FOUND 10 / PARTIAL 0 / MISSING 0, coverage exit
// 0) with the original expectations preserved in this note. Blocks 2-6
// (fragment mode, determinism, check, need) are unchanged.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.resolve(HERE, '../../template/tools/discover.py');
const REG = path.resolve(HERE, '../../../../tall-tale-upgrade/v6-wave/findings6/reg');
const SENTENCE =
  'Happy fox running through a forest, stopping suddenly after noticing a butterfly';

let pass = 0, fail = 0;
function ok(cond, label, extra = '') {
  if (cond) { pass++; console.log(`ok   ${label}`); }
  else { fail++; console.log(`FAIL ${label} ${extra}`); }
}
function run(args) {
  const r = spawnSync('python3', [TOOL, ...args], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout || '', err: r.stderr || '' };
}
const planJson = (extra) =>
  JSON.parse(run([...extra, 'plan', SENTENCE, '--json']).out);
const bySlot = (rows) => Object.fromEntries(rows.map((r) => [r.slot, r]));

// Which fragment files exist at runtime (the improvement test reports them)
const fragFiles = existsSync(REG)
  ? readdirSync(REG).filter((f) => /^reg-.*\.json$/.test(f)).sort()
  : [];
const fragItems = fragFiles.flatMap((f) => {
  const raw = JSON.parse(readFileSync(path.join(REG, f), 'utf8'));
  return Array.isArray(raw) ? raw : raw.items || [];
});
const hasInteractionFrag = fragItems.some(
  (i) => i.kind === 'interaction' || i.category === 'interaction');
console.log(`fragments at runtime: ${fragFiles.length} files (${fragFiles.join(', ')})`);
console.log(`interaction mechanism in fragments: ${hasInteractionFrag}`);

// ---------- 1. fixture vs the MERGED index alone = FOUND 10/0/0 ----------
// (pre-merge this block asserted the v5 baseline 2/4/4 - see header note)
{
  const p = planJson(['--no-fragments']);
  const s = bySlot(p.needs);
  ok(p.needs.length === 10, 'index-alone: 10 needs decomposed', `got ${p.needs.length}`);
  ok(p.score.FOUND === 10 && p.score.PARTIAL === 0 && p.score.MISSING === 0,
     'index-alone: score is FOUND 10 / PARTIAL 0 / MISSING 0 (merged catalog)',
     JSON.stringify(p.score));
  ok(s.character.verdict === 'FOUND' && s.character.item === 'character:finn_fox',
     'index-alone: fox character FOUND via character:finn_fox', JSON.stringify(s.character));
  ok(s.acting.verdict === 'FOUND' && s.acting.item === 'mood:happy',
     'index-alone: happy acting FOUND via mood:happy', JSON.stringify(s.acting));
  ok(s.locomotion.verdict === 'FOUND' && /^clip:run/.test(s.locomotion.item || ''),
     'index-alone: run FOUND via a run clip', JSON.stringify(s.locomotion));
  ok(s.transition.verdict === 'FOUND' &&
     ['clip:decelStop', 'clip:skidStop'].includes(s.transition.item),
     'index-alone: sudden stop FOUND via a stop clip', JSON.stringify(s.transition));
  ok(s.reaction.verdict === 'FOUND', 'index-alone: surprise reaction FOUND');
  ok(s.gaze.verdict === 'FOUND', 'index-alone: gaze FOUND');
  ok(s.secondary.verdict === 'FOUND', 'index-alone: tail/ears FOUND');
  ok(s.interaction.verdict === 'FOUND', 'index-alone: butterfly interaction FOUND');
  ok(s.set.verdict === 'FOUND' && s.set.item === 'set:forest',
     'index-alone: forest FOUND via set:forest', JSON.stringify(s.set));
  ok(s.camera.verdict === 'FOUND', 'index-alone: camera FOUND');
}

// ---------- 2. fixture vs index + fragments = the v6 gains ----------
{
  const p = planJson(['--reg-dir', REG]);
  const s = bySlot(p.needs);
  ok(/fragments \d+ files \(\d+ added/.test(p.catalog),
     'fragments: provenance reports the fragment merge', p.catalog);
  ok(s.character.verdict === 'FOUND' && s.character.item === 'character:finn_fox',
     'fragments: fox FOUND via character:finn_fox (reg-06)', JSON.stringify(s.character));
  ok(s.locomotion.verdict === 'FOUND' && /^clip:run/.test(s.locomotion.item || ''),
     'fragments: run FOUND via a run clip (reg-11)', JSON.stringify(s.locomotion));
  ok(s.transition.verdict === 'FOUND' &&
     ['clip:decelStop', 'clip:skidStop'].includes(s.transition.item),
     'fragments: sudden stop FOUND via a stop clip (reg-11)', JSON.stringify(s.transition));
  ok(s.secondary.verdict === 'FOUND',
     'fragments: tail/ears secondary motion FOUND (reg-14)', JSON.stringify(s.secondary));
  ok(s.gaze.verdict === 'FOUND',
     'fragments: gaze FOUND (reg-16 / reg-08)', JSON.stringify(s.gaze));
  ok(p.score.FOUND > 2 && p.score.MISSING < 4,
     'fragments: improvement direction — FOUND up, MISSING down vs 2/4/4',
     JSON.stringify(p.score));
  if (hasInteractionFrag) {
    ok(s.interaction.verdict !== 'MISSING',
       'fragments: interaction improves once an interaction item is registered',
       JSON.stringify(s.interaction));
  } else {
    ok(s.interaction.verdict === 'MISSING',
       'fragments: interaction still MISSING (no interaction item registered yet)');
  }
}

// ---------- 3. determinism: same query twice -> byte-identical ----------
{
  const a = run(['--reg-dir', REG, 'need', 'sudden stop']);
  const b = run(['--reg-dir', REG, 'need', 'sudden stop']);
  ok(a.out === b.out && a.status === 0, 'determinism: need "sudden stop" byte-identical');
  const c = run(['--reg-dir', REG, 'plan', SENTENCE]);
  const d = run(['--reg-dir', REG, 'plan', SENTENCE]);
  ok(c.out === d.out, 'determinism: plan byte-identical');
}

// ---------- 4. unknown words degrade gracefully ----------
{
  const n = run(['need', 'flibberty zorblax quindle']);
  ok(n.status === 0 && /no matches/.test(n.out) && !/Traceback/.test(n.err),
     'unknown words: need answers honestly, no crash', n.err.slice(0, 200));
  const c = run(['coverage', 'flibberty zorblax quindle']);
  ok(c.status === 1 && /no needs could be decomposed/.test(c.out) && !/Traceback/.test(c.err),
     'unknown words: coverage fails closed (exit 1), no crash');
  const p = run(['plan', 'flibberty zorblax quindle']);
  ok(p.status === 0 && !/Traceback/.test(p.err), 'unknown words: plan does not crash');
}

// ---------- 5. check ----------
{
  const decel = JSON.parse(run(['--reg-dir', REG, 'check', 'decelStop', '--json']).out);
  ok(decel.found === true && decel.ref === 'clip:decelStop',
     'check: decelStop found via fragments');
  ok(decel.params.some((x) => x.name === 'fromSpeed'),
     'check: decelStop params include fromSpeed');
  ok(decel.timing && decel.timing.mode === 'oneshot',
     'check: decelStop timing mode oneshot');
  ok((decel.requires_resolution['ground-plane'] || []).join(' ').includes('stage/rig'),
     'check: requires ground-plane resolves as a stage/rig capability',
     JSON.stringify(decel.requires_resolution));
  const kindForm = run(['--reg-dir', REG, 'check', 'clip:decelStop']);
  ok(kindForm.status === 0, 'check: kind:id form accepted');
  const finn = JSON.parse(run(['--reg-dir', REG, 'check', 'finn_fox', '--json']).out);
  ok(finn.found && finn.provides.includes('tail') && finn.provides.includes('ears:fox'),
     'check: finn_fox provides tail + ears:fox');
  const happy = JSON.parse(run(['check', 'happy', '--json']).out);
  ok(happy.found && happy.params.length === 0,
     'check: v1 item happy found, params honestly empty');
  const typo = run(['--reg-dir', REG, 'check', 'decelStp']);
  ok(typo.status === 1 && /decelStop/.test(typo.out),
     'check: unknown id exits 1 with a suggestion', typo.out.slice(0, 160));
  const none = run(['check', 'nonexistent-widget-xyz']);
  ok(none.status === 1 && /NOT FOUND/.test(none.out), 'check: unknown id -> NOT FOUND, exit 1');
}

// ---------- 6. need: explainable ranking + kind filter ----------
{
  const r = run(['--reg-dir', REG, 'need', 'sudden stop']);
  ok(r.status === 0 && /decelStop/.test(r.out) && /why:/.test(r.out),
     'need: stop results carry WHY lines');
  const j = JSON.parse(run(['--reg-dir', REG, 'need', 'stop', '--kind', 'clip', '--json']).out);
  ok(j.results.length > 0 && j.results.every((x) => x.kind === 'clip'),
     'need: --kind clip restricts results to clips');
}

// ---------- 7. coverage: the Rule-4 gate ----------
{
  const alone = run(['--no-fragments', 'coverage', SENTENCE]);
  ok(alone.status === 0 && /COVERED/.test(alone.out),
     'coverage: merged catalog passes the gate (COVERED, exit 0)');
  const p = planJson(['--reg-dir', REG]);
  const cov = run(['--reg-dir', REG, 'coverage', SENTENCE]);
  ok(cov.status === (p.score.MISSING === 0 ? 0 : 1),
     'coverage: exit code agrees with the plan MISSING count',
     `plan=${JSON.stringify(p.score)} exit=${cov.status}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
