// v7.6 persistent-location continuity tests (template/src/core/worlds.ts):
// registration, per-shot tagging, worldChange coverage, registration
// conflicts, and reset isolation. The module is pure (no three.js), so bun
// imports the TypeScript source directly.
const { registerLocation, tagShotLocation, worldContinuityReport, resetWorldRegistry } =
  await import('../../template/src/core/worlds.ts');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. Registration + consistent tagging: no violations, full report shape.
resetWorldRegistry();
registerLocation('post-office', { set: 'interior', atmosphere: 'noon' });
registerLocation('main-street', { set: 'mainStreet', atmosphere: 'noon', timeOfDay: 'morning' });
tagShotLocation('S02', 'post-office');
tagShotLocation('S04', 'post-office');
tagShotLocation('S01', 'main-street');
{
  const r = worldContinuityReport();
  ok(r.violations.length === 0, `consistent tagging has no violations (got ${JSON.stringify(r.violations)})`);
  ok(eq(r.taggedShots, ['S01', 'S02', 'S04']), 'taggedShots lists every tagged shot, sorted');
  const po = r.locations.find((l) => l.id === 'post-office');
  ok(po && po.set === 'interior' && po.atmosphere === 'noon' && eq(po.shots, ['S02', 'S04']),
    'locations summary carries the canonical def and its shots');
  const ms = r.locations.find((l) => l.id === 'main-street');
  ok(ms && ms.timeOfDay === 'morning', 'timeOfDay is tracked in the summary');
}

// 2. Conflicting atmosphere on a tagged shot, NO worldChange: violation.
resetWorldRegistry();
registerLocation('meadow', { set: 'meadow', atmosphere: 'noon' });
tagShotLocation('S06', 'meadow');
tagShotLocation('S09', 'meadow', { atmosphere: 'storm' });
{
  const r = worldContinuityReport();
  ok(r.violations.length === 1, `one violation for the undeclared storm (got ${JSON.stringify(r.violations)})`);
  const v = r.violations[0];
  ok(v && v.location === 'meadow' && v.field === 'atmosphere', 'violation names the location and field');
  ok(v && eq(v.values, ['noon', 'storm']), 'violation lists both values, sorted');
  ok(v && v.shots.includes('S09') && v.shots.includes('S06'), 'violation lists the deviating shot and a canonical-side shot');
}

// 3. The same conflict WITH a worldChange declaration: no violation.
resetWorldRegistry();
registerLocation('meadow', { set: 'meadow', atmosphere: 'noon' });
tagShotLocation('S06', 'meadow');
tagShotLocation('S09', 'meadow', { atmosphere: 'storm', worldChange: 'storm arrives over the meadow' });
{
  const r = worldContinuityReport();
  ok(r.violations.length === 0, `declared worldChange covers the change (got ${JSON.stringify(r.violations)})`);
}

// 4. Conflicting set on a tagged shot: violation on the set field.
resetWorldRegistry();
registerLocation('grandma-house', { set: 'meadow', atmosphere: 'noon' });
tagShotLocation('S03', 'grandma-house');
tagShotLocation('S18', 'grandma-house', { set: 'interior' });
{
  const r = worldContinuityReport();
  ok(r.violations.length === 1 && r.violations[0].field === 'set',
    `set conflict is a set violation (got ${JSON.stringify(r.violations)})`);
  ok(eq(r.violations[0].values, ['interior', 'meadow']), 'set violation lists both set signatures');
}

// 5. Conflicting re-registration is recorded, never silently overwritten:
//    the first def stays canonical and the conflict is itself a violation.
resetWorldRegistry();
registerLocation('post-office', { set: 'interior', atmosphere: 'noon' });
registerLocation('post-office', { set: 'interior', atmosphere: 'night' });
{
  const r = worldContinuityReport();
  ok(r.violations.length === 1 && r.violations[0].field === 'atmosphere',
    `registration conflict surfaces as a violation (got ${JSON.stringify(r.violations)})`);
  ok(eq(r.violations[0].shots, []), 'registration conflict with no tagged shots lists no shots');
  const po = r.locations.find((l) => l.id === 'post-office');
  ok(po && po.atmosphere === 'noon', 'first registration stays canonical (no silent overwrite)');
}

// 6. Identical re-registration is harmless.
resetWorldRegistry();
registerLocation('post-office', { set: 'interior', atmosphere: 'noon' });
registerLocation('post-office', { set: 'interior', atmosphere: 'noon' });
tagShotLocation('S02', 'post-office');
ok(worldContinuityReport().violations.length === 0, 'identical re-registration raises nothing');

// 7. A timeOfDay difference alone is tracked, not a violation.
resetWorldRegistry();
registerLocation('main-street', { set: 'mainStreet', atmosphere: 'dusk', timeOfDay: 'evening' });
tagShotLocation('S01', 'main-street', { timeOfDay: 'night' });
ok(worldContinuityReport().violations.length === 0, 'timeOfDay drift alone is not a violation field');

// 8. Unregistered location: judged against its own first use.
resetWorldRegistry();
tagShotLocation('S01', 'nowhere', { atmosphere: 'noon' });
tagShotLocation('S02', 'nowhere', { atmosphere: 'fog' });
{
  const r = worldContinuityReport();
  ok(r.violations.length === 1 && r.violations[0].location === 'nowhere',
    `unregistered location still conflicts with itself (got ${JSON.stringify(r.violations)})`);
  const loc = r.locations.find((l) => l.id === 'nowhere');
  ok(loc && loc.set === null && loc.atmosphere === null, 'unregistered location summary has null def fields');
}

// 9. Reset clears registrations and tags completely.
resetWorldRegistry();
registerLocation('post-office', { set: 'interior', atmosphere: 'noon' });
tagShotLocation('S02', 'post-office');
resetWorldRegistry();
{
  const r = worldContinuityReport();
  ok(r.violations.length === 0 && r.taggedShots.length === 0 && r.locations.length === 0,
    'resetWorldRegistry empties the registry');
}

console.log(`worlds.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
