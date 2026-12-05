// Persistent location registry: declare each PLACE once, tag every shot with
// the place it stages, and the continuity report proves the same place is the
// same place every time it appears (mission §8 — cinematic environment
// continuity).
//
//   registerLocation('post-office', { set: 'interior', atmosphere: 'noon' })
//     — once, when the story's sets are built. `set` is the builder/set
//     signature id that stages the place (e.g. 'mainStreet', 'interior',
//     'meadow'); `atmosphere` is the applyAtmosphere preset the place lives
//     under; `timeOfDay` is optional free text ('morning', 'night', …).
//   tagShotLocation('S02', 'post-office')
//     — once per shot, in the shot list. A tag may carry per-shot overrides
//     ({ set, atmosphere, timeOfDay }) for what the shot actually staged when
//     it deviates from the registered def, and a `worldChange` reason when
//     the STORY explicitly changes the place (a storm arrives, night falls):
//     a declared change is continuity, an undeclared one is a violation.
//   worldContinuityReport()
//     — pure read of the registry: violations, the tagged shot ids, and one
//     summary row per location. Deterministic (everything sorted), so the
//     capture check can print the same verdict on every run.
//
// Registering the same id twice with a different set/atmosphere is RECORDED,
// never silently overwritten: the first registration stays canonical and the
// conflict surfaces in the report as a violation no worldChange can cover
// (two builders disagreeing about what a place IS is not a story change).
//
// This module is a registry, not per-frame state: it holds no time, seeks
// nothing, and imports nothing — tagging a shot changes no staging, camera
// or timing behaviour whatsoever.

/** The one true staging identity of a persistent location. */
export interface LocationDef {
  /** Builder/set signature id that stages the place (e.g. 'mainStreet'). */
  set: string;
  /** Atmosphere preset the place lives under (e.g. 'noon', 'storm'). */
  atmosphere: string;
  /** Optional free-text time of day ('morning', 'night', …). Tracked and
   *  reported, but never itself a violation field — a place may be revisited
   *  at another hour; what must not drift undeclared is its set/atmosphere. */
  timeOfDay?: string;
}

/** Per-shot tag options: what THIS shot staged, when it deviates. */
export interface LocationTagOptions {
  /** The story explicitly changes the place in this shot ('storm arrives',
   *  'night falls'). A non-empty reason covers this shot's set/atmosphere
   *  deviations from the location's canonical def. */
  worldChange?: string;
  /** This shot staged the place on a different set than registered. */
  set?: string;
  /** This shot staged the place under a different atmosphere than registered. */
  atmosphere?: string;
  /** This shot's time of day, when it differs from the registered def. */
  timeOfDay?: string;
}

/** One continuity violation: a location whose set or atmosphere is not one
 *  consistent value across its registrations and tagged shots. */
export interface WorldViolation {
  location: string;
  field: 'set' | 'atmosphere';
  /** Every distinct value seen for the field, sorted. */
  values: string[];
  /** The shots on the conflicting sides (the uncovered deviators, plus a
   *  canonical-side shot when one exists). Empty when the conflict is
   *  between registrations and no shot is tagged to the location. */
  shots: string[];
}

/** One summary row per location in the report. */
export interface WorldLocationSummary {
  id: string;
  /** Canonical (first-registered) values; null when the location was only
   *  ever tagged, never registered. */
  set: string | null;
  atmosphere: string | null;
  timeOfDay: string | null;
  /** Shot ids tagged to this location, sorted. */
  shots: string[];
}

export interface WorldContinuityReport {
  violations: WorldViolation[];
  /** Every shot id carrying a location tag, sorted. */
  taggedShots: string[];
  locations: WorldLocationSummary[];
}

interface LocationRecord {
  /** The canonical def: the FIRST registration. Never overwritten. */
  def: LocationDef;
  /** Every registration ever made for the id, in order — conflicts are
   *  recorded here, not silently dropped. */
  registrations: LocationDef[];
}

interface ShotTag {
  location: string;
  opts: LocationTagOptions;
}

const locationRecords = new Map<string, LocationRecord>();
const shotTags = new Map<string, ShotTag>();

const VIOLATION_FIELDS = ['set', 'atmosphere'] as const;

/**
 * Declare a persistent location once. Re-registering the same id with the
 * same def is a no-op in effect; re-registering with a different set or
 * atmosphere is recorded and reported as a violation (see header).
 */
export function registerLocation(id: string, def: LocationDef): void {
  const rec = locationRecords.get(id);
  if (!rec) {
    locationRecords.set(id, { def: { ...def }, registrations: [{ ...def }] });
    return;
  }
  rec.registrations.push({ ...def });
}

/**
 * Tag a shot with the location it stages. Re-tagging the same shot replaces
 * its tag. Per-shot set/atmosphere overrides describe what the shot actually
 * staged; a deviation from the canonical def needs a `worldChange` reason
 * on the deviating tag, or the report flags it.
 */
export function tagShotLocation(shotId: string, locationId: string, opts: LocationTagOptions = {}): void {
  shotTags.set(shotId, { location: locationId, opts: { ...opts } });
}

/** Clear every registration and tag (tests / capture-check isolation). */
export function resetWorldRegistry(): void {
  locationRecords.clear();
  shotTags.clear();
}

const uniqSorted = (xs: string[]): string[] => [...new Set(xs)].sort();

/**
 * The continuity verdict over everything registered and tagged so far.
 * A violation is raised for a location + field when the distinct values
 * seen (registrations + tagged shots' effective values) number more than
 * one AND the difference is not fully covered: every tagged shot whose
 * effective value deviates from the canonical value must carry its own
 * worldChange declaration, and a conflict between registrations is never
 * coverable. Pure and deterministic — same registry in, same report out.
 */
export function worldContinuityReport(): WorldContinuityReport {
  const locationIds = uniqSorted([
    ...locationRecords.keys(),
    ...[...shotTags.values()].map((t) => t.location),
  ]);
  const violations: WorldViolation[] = [];
  const locations: WorldLocationSummary[] = [];

  for (const id of locationIds) {
    const rec = locationRecords.get(id);
    const tags = [...shotTags.entries()]
      .filter(([, t]) => t.location === id)
      .map(([shot, t]) => ({ shot, opts: t.opts }));
    locations.push({
      id,
      set: rec ? rec.def.set : null,
      atmosphere: rec ? rec.def.atmosphere : null,
      timeOfDay: rec?.def.timeOfDay ?? null,
      shots: uniqSorted(tags.map((t) => t.shot)),
    });

    for (const field of VIOLATION_FIELDS) {
      // The canonical value: the first registration's, else the first
      // tagged shot's effective value (an unregistered location is judged
      // against its own first use).
      const canonical: string | null = rec
        ? rec.def[field]
        : (tags.map((t) => t.opts[field]).find((v) => v != null) ?? null);
      const regValues = rec ? uniqSorted(rec.registrations.map((r) => r[field])) : [];
      const regConflict = regValues.length > 1;
      // Each tagged shot's effective value: its override, else canonical.
      const observed = tags
        .map((t) => ({ shot: t.shot, opts: t.opts, value: t.opts[field] ?? canonical }))
        .filter((o): o is { shot: string; opts: LocationTagOptions; value: string } => o.value != null);
      const values = uniqSorted([...regValues, ...observed.map((o) => o.value)]);
      if (values.length <= 1) continue;

      const deviators = observed.filter((o) => o.value !== canonical);
      const uncovered = deviators.filter((o) => !(o.opts.worldChange ?? '').trim());
      if (!regConflict && uncovered.length === 0) continue; // every change is story-declared

      const baseline = observed.find((o) => o.value === canonical);
      const shots = regConflict
        ? uniqSorted(observed.map((o) => o.shot))
        : uniqSorted([...uncovered.map((o) => o.shot), ...(baseline ? [baseline.shot] : [])]);
      violations.push({ location: id, field, values, shots });
    }
  }

  violations.sort((a, b) => (a.location === b.location ? (a.field < b.field ? -1 : 1) : a.location < b.location ? -1 : 1));
  return { violations, taggedShots: uniqSorted([...shotTags.keys()]), locations };
}
