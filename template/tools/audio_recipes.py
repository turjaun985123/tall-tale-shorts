"""Tall Tale v6 — audio recipes + music intelligence (Agent 25).

Named mix recipes as DATA, plus a pure builder that compiles a recipe +
clip events (+ an existing cues.json) into a mix.py-compatible cue list.

  python3 tools/audio_recipes.py list
  python3 tools/audio_recipes.py validate
  python3 tools/audio_recipes.py build RECIPE EVENTS.json [--cues CUES.json]
                                       [--words WORDS.json] [--plan PLAN.json]
                                       [-o OUT.json]

WHY THIS EXISTS. mix.py (the renderer of record) owns 21 soft SFX
synthesizers and 3 music generators, and it SKIPS unknown cue types with a
printed line. Clip seats (09/12) emit semantic event names — 'takeoff',
'land', 'fall-impact', 'trip', 'slip', 'recover', 'lose-balance', 'roll',
'push-up' (template/src/core/actions.ts) and the literal 'pop' / 'inhale'
(template/src/core/cliplib.ts). Somebody has to turn those events into
mix.py cues, per film mood, deterministically. That is this file.

DISCIPLINE INHERITED, NEVER RE-TARGETED. The loudness contract lives in
mix.py / measure.py (integrated -14 LUFS, TP <= -1 dBTP, music ducked
under the voice inside mix.py itself). Recipes never restate a loudness
target; a recipe's "ducking" profile only shapes the SFX cues THIS builder
places (gain scale under narration + an SFX-bus peak ceiling enforced
before mix.py ever sees the cues).

VOCABULARY. FX_NAMES / FX_LEVEL_DB / FX_DURATION below mirror mix.py's
FX / LEVEL tables and synth default lengths. mix.py is the source of
truth; tests/25 parses mix.py's source and fails if these tables drift.
An unknown event name, an unknown synth, an unknown music style or an
unknown base-cue type is a HARD ERROR (RecipeError) whose message lists
the valid set — never a silent skip (the anti-mix.py behaviour, on
purpose: a skipped cue at build time is a missing sound at film time).

PURITY. build_cues is a pure function of its inputs: no clock, no RNG, no
filesystem. Same inputs -> byte-identical output, in any input order.

RESERVED FIELD — `dist` (v7.0 cue-schema reservation; b2-16 P9 /
b3-22 §3.4). A base cue may carry optional `dist`: number, metres, > 0.
Its semantics are reserved for a future distance law (gain/filter
adjustment applied by that law, -14 * log10(d/d0) family); absent =
today's behaviour exactly. Reservation only: build_cues passes `dist`
on base cues through untouched and never applies it (the peak model,
ducking and intensity scaling all ignore it), nothing in v7.0 writes
it, and mix.py explicitly ignores it — a cues file carrying `dist`
mixes byte-identically to the same file without it.
"""
import json
import sys

# ---------------------------------------------------------------- vocabulary
# Mirrored from template/tools/mix.py (FX :122, LEVEL :124, synth bodies).
FX_LEVEL_DB = {
    'ding': -17, 'chirp': -19, 'chug': -20, 'stamp': -12, 'inhale': -15,
    'heartbeat': -8, 'whoosh': -17, 'slide': -19, 'pop': -14, 'plop': -15,
    'gulp': -11, 'boing': -15, 'bubbles': -21, 'sizzle': -18, 'sparkle': -17,
    'thud': -11, 'slam': -9, 'sting': -12, 'tock': -18, 'zip': -14,
    'alarm': -17,
    'pencil_draw': -18, 'paper_soft': -17, 'cloth_rustle': -18,
    'door_latch': -14, 'rain_window': -19, 'clock_tick': -18,
}
# Default audible length (s) of each synth at mix.py's own defaults — the
# overlap model for the bus ceiling. A cue's explicit `dur` overrides it.
FX_DURATION = {
    'ding': 1.4, 'chirp': 1.0, 'chug': 2.0, 'stamp': 0.18, 'inhale': 1.0,
    'heartbeat': 0.45, 'whoosh': 0.38, 'slide': 1.0, 'pop': 0.11,
    'plop': 0.14, 'gulp': 0.40, 'boing': 0.42, 'bubbles': 2.0,
    'sizzle': 1.0, 'sparkle': 1.6, 'thud': 0.35, 'slam': 0.5,
    'sting': 0.7, 'tock': 0.09, 'zip': 0.32, 'alarm': 2.0,
    'pencil_draw': 1.2, 'paper_soft': 0.45, 'cloth_rustle': 0.42,
    'door_latch': 0.36, 'rain_window': 2.0, 'clock_tick': 2.0,
}
# Synths whose mix.py signature takes a duration argument `d` — only these
# may carry a gain ENVELOPE (see below); a fixed-length synth cannot be
# staircased because mix.py would replay it in full at every step.
FX_DUR_AWARE = frozenset(
    ['whoosh', 'slide', 'bubbles', 'sizzle', 'sparkle', 'chirp', 'chug',
     'alarm', 'inhale', 'pencil_draw', 'rain_window', 'clock_tick'])
FX_NAMES = sorted(FX_LEVEL_DB)
# script.json "music" values mix.py resolves itself (a file path is also
# legal there; the builder passes path-like styles through, flagged).
MUSIC_STYLES = ('bed', 'bounce', 'tension', 'piano', 'none')
# The clip-event vocabulary the engine actually emits today (grep evidence
# in findings6/p4-25.md). 'pop'/'inhale' double as FX names.
EVENT_VOCABULARY = (
    'takeoff', 'land', 'fall-impact', 'trip', 'slip', 'recover',
    'lose-balance', 'roll', 'push-up', 'pop', 'inhale',
)
# mix.py's master discipline, restated ONLY as documentation constants.
MIX_TARGET_LUFS = -14.0
MIX_TRUE_PEAK_DBTP = -1.0
MIX_MUSIC_DB_UNDER_VOICE = -24   # mix.py: music bed level when narration exists
MIX_MUSIC_DB_NO_VOICE = -20      # mix.py: music bed level without narration


class RecipeError(ValueError):
    """A recipe, event, cue or plan failed validation. Always loud."""


def _db(dbv):
    return 10 ** (dbv / 20.0)


def _r4(x):
    """Round to 4 dp — deterministic JSON output (sub-sample at 48 kHz)."""
    return round(float(x), 4)


def _is_music_path(style):
    return isinstance(style, str) and ('/' in style or style.lower().endswith(
        ('.mp3', '.wav', '.ogg', '.flac', '.m4a')))


# ------------------------------------------------------------------- recipes
# A recipe is pure JSON data (round-trip tested):
#   music:   {"style": <mix.py music value>} — bed/bounce/tension/none/path
#   ducking: {"voiceDuck": gain multiplier for cues starting inside a
#             narration window, "busCeiling": max summed SFX peak (linear,
#             mix.py peak model), "sfxScale": overall placed-cue scale}
#   rules:   event name -> {"fx", "gain", "offset" (s, may be negative),
#             optional "dur", "pan", "envelope": {"attack" s, "release" s,
#             "steps" n} (dur-aware synths only)}
#   pulses:  deterministic ambience grid: {"fx", "every", "gain",
#             "from" (default 0), "until" (default: film end), "dur"?}
def _rules(**kw):
    return {name: dict(spec) for name, spec in kw.items()}


RECIPES = {
    'forest_calm': {
        'name': 'Forest calm — soft bed, birdsong pulses, gentle landings',
        'music': {'style': 'bed'},
        'ducking': {'voiceDuck': 0.75, 'busCeiling': 1.0, 'sfxScale': 0.9},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.7, 'offset': -0.05},
            land={'fx': 'plop', 'gain': 0.6, 'offset': 0.0},
            **{'fall-impact': {'fx': 'thud', 'gain': 0.5, 'offset': 0.0}},
            trip={'fx': 'plop', 'gain': 0.5, 'offset': 0.0},
            slip={'fx': 'slide', 'gain': 0.5, 'offset': 0.0},
            recover={'fx': 'sparkle', 'gain': 0.5, 'offset': 0.05},
            **{'lose-balance': {'fx': 'slide', 'gain': 0.45, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.4, 'offset': 0.0},
            **{'push-up': {'fx': 'pop', 'gain': 0.4, 'offset': 0.0}},
            pop={'fx': 'pop', 'gain': 0.6, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 0.8, 'offset': 0.0},
        ),
        'pulses': [
            {'fx': 'chirp', 'every': 6.5, 'gain': 0.45, 'from': 2.0},
        ],
    },
    'tension_rise': {
        'name': 'Tension rise — tension drone, hard landings, swelling breath',
        'music': {'style': 'tension'},
        'ducking': {'voiceDuck': 0.7, 'busCeiling': 1.0, 'sfxScale': 1.0},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.9, 'offset': -0.04},
            land={'fx': 'thud', 'gain': 0.8, 'offset': 0.0},
            **{'fall-impact': {'fx': 'slam', 'gain': 0.7, 'offset': 0.0}},
            trip={'fx': 'thud', 'gain': 0.7, 'offset': 0.0},
            slip={'fx': 'zip', 'gain': 0.7, 'offset': 0.0},
            recover={'fx': 'inhale', 'gain': 0.9, 'offset': 0.0},
            **{'lose-balance': {'fx': 'heartbeat', 'gain': 0.8, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.6, 'offset': 0.0},
            **{'push-up': {'fx': 'gulp', 'gain': 0.6, 'offset': 0.0}},
            pop={'fx': 'pop', 'gain': 0.5, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 1.0, 'offset': -0.1,
                    'dur': 1.4, 'envelope': {'attack': 0.9, 'release': 0.3}},
        ),
        'pulses': [],
    },
    'comedy_light': {
        'name': 'Comedy light — bounce music, boing physics, dry pops',
        'music': {'style': 'bounce'},
        'ducking': {'voiceDuck': 0.8, 'busCeiling': 1.0, 'sfxScale': 1.0},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.8, 'offset': -0.05},
            land={'fx': 'boing', 'gain': 0.7, 'offset': 0.0},
            **{'fall-impact': {'fx': 'boing', 'gain': 0.9, 'offset': 0.0}},
            trip={'fx': 'boing', 'gain': 0.8, 'offset': 0.0},
            slip={'fx': 'slide', 'gain': 0.9, 'offset': -0.05},
            recover={'fx': 'sparkle', 'gain': 0.7, 'offset': 0.05},
            **{'lose-balance': {'fx': 'boing', 'gain': 0.6, 'offset': 0.0}},
            roll={'fx': 'boing', 'gain': 0.5, 'offset': 0.0},
            **{'push-up': {'fx': 'pop', 'gain': 0.7, 'offset': 0.0}},
            pop={'fx': 'pop', 'gain': 1.0, 'offset': 0.0},
            inhale={'fx': 'gulp', 'gain': 0.7, 'offset': 0.0},
        ),
        'pulses': [],
    },
    'night_unease': {
        'name': 'Night unease — tension drone at low level, sounds kept small and close',
        'music': {'style': 'tension'},
        'ducking': {'voiceDuck': 0.65, 'busCeiling': 0.9, 'sfxScale': 0.8},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.5, 'offset': 0.0},
            land={'fx': 'thud', 'gain': 0.6, 'offset': 0.0},
            **{'fall-impact': {'fx': 'thud', 'gain': 0.9, 'offset': 0.0}},
            trip={'fx': 'plop', 'gain': 0.5, 'offset': 0.0},
            slip={'fx': 'slide', 'gain': 0.4, 'offset': 0.0},
            recover={'fx': 'inhale', 'gain': 0.7, 'offset': 0.0},
            **{'lose-balance': {'fx': 'heartbeat', 'gain': 0.7, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.35, 'offset': 0.0},
            **{'push-up': {'fx': 'gulp', 'gain': 0.4, 'offset': 0.0}},
            pop={'fx': 'pop', 'gain': 0.35, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 0.9, 'offset': 0.0},
        ),
        'pulses': [],
    },
    'triumph_soft': {
        'name': 'Triumph soft — bed music, golden pops, sparkle recoveries',
        'music': {'style': 'bed'},
        'ducking': {'voiceDuck': 0.75, 'busCeiling': 1.0, 'sfxScale': 1.0},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.8, 'offset': -0.05},
            land={'fx': 'plop', 'gain': 0.7, 'offset': 0.0},
            **{'fall-impact': {'fx': 'thud', 'gain': 0.6, 'offset': 0.0}},
            trip={'fx': 'plop', 'gain': 0.6, 'offset': 0.0},
            slip={'fx': 'slide', 'gain': 0.6, 'offset': 0.0},
            recover={'fx': 'sparkle', 'gain': 0.9, 'offset': 0.05},
            **{'lose-balance': {'fx': 'slide', 'gain': 0.5, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.5, 'offset': 0.0},
            **{'push-up': {'fx': 'pop', 'gain': 0.6, 'offset': 0.0}},
            pop={'fx': 'sparkle', 'gain': 0.8, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 0.7, 'offset': 0.0},
        ),
        'pulses': [],
    },
    'grief_piano': {
        # mix.py has no piano generator; the name is the MOOD. The music is
        # the soft 'bed' pad at grief-level SFX gains, relief carried by a
        # single 'ding' bell on recover. Flagged in findings6/p4-25.md —
        # never presented as a real piano track.
        'name': 'Grief (piano mood) — bed pad, sparse low cues, one bell of relief',
        'music': {'style': 'bed'},
        'ducking': {'voiceDuck': 0.6, 'busCeiling': 0.9, 'sfxScale': 0.7},
        'rules': _rules(
            takeoff={'fx': 'whoosh', 'gain': 0.4, 'offset': 0.0},
            land={'fx': 'plop', 'gain': 0.45, 'offset': 0.0},
            **{'fall-impact': {'fx': 'thud', 'gain': 0.55, 'offset': 0.0}},
            trip={'fx': 'plop', 'gain': 0.4, 'offset': 0.0},
            slip={'fx': 'slide', 'gain': 0.4, 'offset': 0.0},
            recover={'fx': 'ding', 'gain': 0.5, 'offset': 0.1},
            **{'lose-balance': {'fx': 'slide', 'gain': 0.35, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.3, 'offset': 0.0},
            **{'push-up': {'fx': 'gulp', 'gain': 0.35, 'offset': 0.0}},
            pop={'fx': 'pop', 'gain': 0.3, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 0.8, 'offset': 0.0},
        ),
        'pulses': [],
    },
    'chase_pulse': {
        'name': 'Chase pulse — tension music, stamps and zips, rides hot',
        'music': {'style': 'tension'},
        'ducking': {'voiceDuck': 0.85, 'busCeiling': 1.0, 'sfxScale': 1.0},
        'rules': _rules(
            takeoff={'fx': 'zip', 'gain': 0.8, 'offset': -0.03},
            land={'fx': 'stamp', 'gain': 0.7, 'offset': 0.0},
            **{'fall-impact': {'fx': 'slam', 'gain': 0.8, 'offset': 0.0}},
            trip={'fx': 'stamp', 'gain': 0.8, 'offset': 0.0},
            slip={'fx': 'zip', 'gain': 0.9, 'offset': -0.03},
            recover={'fx': 'pop', 'gain': 0.6, 'offset': 0.0},
            **{'lose-balance': {'fx': 'stamp', 'gain': 0.6, 'offset': 0.0}},
            roll={'fx': 'slide', 'gain': 0.7, 'offset': 0.0, 'dur': 0.8},
            **{'push-up': {'fx': 'chug', 'gain': 0.6, 'offset': 0.0, 'dur': 0.5}},
            pop={'fx': 'pop', 'gain': 0.8, 'offset': 0.0},
            inhale={'fx': 'inhale', 'gain': 0.9, 'offset': 0.0, 'dur': 0.7},
        ),
        'pulses': [],
    },
}


# --------------------------------------------------------------- validation
def _valid_fx_msg():
    return 'valid FX: ' + ', '.join(FX_NAMES)


def _valid_music_msg():
    return 'valid music styles: ' + ', '.join(MUSIC_STYLES) + \
        ' (or a path to an audio file)'


def validate_recipe(recipe, rid='<recipe>'):
    """Structural + vocabulary validation. Raises RecipeError, loudly."""
    if not isinstance(recipe, dict):
        raise RecipeError(f'recipe {rid}: not an object')
    music = (recipe.get('music') or {}).get('style')
    if music is None:
        raise RecipeError(f'recipe {rid}: missing music.style — '
                          + _valid_music_msg())
    if music not in MUSIC_STYLES and not _is_music_path(music):
        raise RecipeError(f'recipe {rid}: unknown music style {music!r} — '
                          + _valid_music_msg())
    duck = recipe.get('ducking') or {}
    for key in ('voiceDuck', 'sfxScale'):
        if key in duck and not (0.0 < float(duck[key]) <= 1.0):
            raise RecipeError(
                f'recipe {rid}: ducking.{key} must be in (0, 1], '
                f'got {duck[key]!r}')
    if 'busCeiling' in duck and not (0.0 < float(duck['busCeiling']) <= 2.0):
        raise RecipeError(
            f'recipe {rid}: ducking.busCeiling must be in (0, 2], '
            f'got {duck["busCeiling"]!r}')
    rules = recipe.get('rules')
    if not isinstance(rules, dict) or not rules:
        raise RecipeError(f'recipe {rid}: rules must be a non-empty object')
    for event, rule in sorted(rules.items()):
        if not isinstance(rule, dict) or 'fx' not in rule:
            raise RecipeError(
                f'recipe {rid}: rule for event {event!r} has no "fx" — '
                + _valid_fx_msg())
        if rule['fx'] not in FX_LEVEL_DB:
            raise RecipeError(
                f'recipe {rid}: rule for event {event!r} names unknown '
                f'synth {rule["fx"]!r} — ' + _valid_fx_msg())
        env = rule.get('envelope')
        if env is not None:
            if rule['fx'] not in FX_DUR_AWARE:
                raise RecipeError(
                    f'recipe {rid}: event {event!r} puts an envelope on '
                    f'{rule["fx"]!r}, a fixed-length synth mix.py cannot '
                    f'staircase — envelope-capable FX: '
                    + ', '.join(sorted(FX_DUR_AWARE)))
            for key in ('attack', 'release'):
                if key in env and float(env[key]) < 0:
                    raise RecipeError(
                        f'recipe {rid}: event {event!r} envelope.{key} '
                        f'must be >= 0')
    for pulse in recipe.get('pulses') or []:
        if pulse.get('fx') not in FX_LEVEL_DB:
            raise RecipeError(
                f'recipe {rid}: pulse names unknown synth '
                f'{pulse.get("fx")!r} — ' + _valid_fx_msg())
        if not (float(pulse.get('every', 0)) > 0):
            raise RecipeError(
                f'recipe {rid}: pulse "every" must be > 0 seconds')
    return recipe


def validate_all():
    for rid, recipe in sorted(RECIPES.items()):
        validate_recipe(recipe, rid)
    return sorted(RECIPES)


def get_recipe(recipe):
    """Accept a recipe id or a recipe dict; return (id, validated dict)."""
    if isinstance(recipe, str):
        if recipe not in RECIPES:
            raise RecipeError(
                f'unknown recipe {recipe!r} — valid recipes: '
                + ', '.join(sorted(RECIPES)))
        return recipe, validate_recipe(RECIPES[recipe], recipe)
    return recipe.get('id', '<inline>'), validate_recipe(recipe)


# ------------------------------------------------------------------- helpers
def windows_from_words(words):
    """Narration-active windows from words.json [{w, line, s, e}]: one
    merged [start, end] span per line, sorted. Pure."""
    spans = {}
    for w in words or []:
        line = w['line']
        s, e = float(w['s']), float(w['e'])
        if line in spans:
            spans[line][0] = min(spans[line][0], s)
            spans[line][1] = max(spans[line][1], e)
        else:
            spans[line] = [s, e]
    return sorted(spans.values())


def _in_windows(t, windows):
    return any(s <= t < e for s, e in windows or [])


def _intensity_at(plan, t):
    """Piecewise-linear music-plan intensity at t (the plan dict is the
    contract — music_plan.py emits it, this reads it; no cross-import)."""
    if not plan:
        return 1.0
    sections = plan.get('sections') or []
    for sec in sections:
        if sec['from'] <= t < sec['to'] or (t == plan.get('duration')
                                            and t == sec['to']):
            a, b = float(sec['from']), float(sec['to'])
            u = 0.0 if b <= a else (t - a) / (b - a)
            return float(sec['intensityFrom']) + \
                (float(sec['intensityTo']) - float(sec['intensityFrom'])) * u
    if sections and t < sections[0]['from']:
        return float(sections[0]['intensityFrom'])
    if sections:
        return float(sections[-1]['intensityTo'])
    return 1.0


def _envelope_shape(u, attack_frac, release_frac):
    """Gain-envelope shape at normalised position u in [0, 1]: ramps
    0.25 -> 1 across the attack, holds, releases 1 -> 0.3. Never 0 — the
    sound starts when its event starts."""
    if attack_frac > 0 and u < attack_frac:
        return 0.25 + 0.75 * (u / attack_frac)
    if release_frac > 0 and u > 1.0 - release_frac:
        return 1.0 - 0.7 * ((u - (1.0 - release_frac)) / release_frac)
    return 1.0


def _expand_envelope(fx, t, dur, gain, env):
    """Realise a gain envelope in mix.py's cue language: a staircase of
    short cues whose flat gains trace the shape. Deterministic."""
    steps = int(env.get('steps') or 0)
    if steps <= 0:
        steps = max(2, min(16, round(dur / 0.2)))
    step = dur / steps
    a = float(env.get('attack', 0.0)) / dur if dur > 0 else 0.0
    r = float(env.get('release', 0.0)) / dur if dur > 0 else 0.0
    out = []
    for k in range(steps):
        g = gain * _envelope_shape((k + 0.5) / steps, a, r)
        out.append({'t': t + k * step, 'type': fx, 'gain': g, 'dur': step})
    return out


def _cue_peak(cue):
    """mix.py's peak model for one cue: synth normalised, scaled by
    db(LEVEL) and the cue gain, x0.9 headroom (mix.py's own constants)."""
    return 0.9 * _db(FX_LEVEL_DB[cue['type']]) * float(cue.get('gain', 1.0))


def _resolve_duration(duration, base_doc, events):
    if duration is not None:
        return float(duration)
    if base_doc and base_doc.get('duration') is not None:
        return float(base_doc['duration'])
    if events:
        return max(float(e['t']) for e in events) + 2.0
    return 0.0


# ------------------------------------------------------------------- builder
def build_cues(recipe, events, base_cues=None, voice_windows=None,
               plan=None, duration=None):
    """Compile a recipe + clip events into a mix.py-compatible cue list.

    recipe:       a RECIPES id or a recipe dict (see RECIPES for the shape)
    events:       clip events in FILM time: [{t, cue, gain?}] — the S3
                  seam's ClipEvent list (clips.ts), names per
                  EVENT_VOCABULARY; an event the recipe has no rule for
                  falls back to a literal FX placement IFF its name is an
                  FX name, else RecipeError listing the valid set.
    base_cues:    an existing cues.json dict {"duration", "cues"} (or a
                  bare cue list): author cues pass through, validated.
                  A base cue's reserved `dist` (number, metres, > 0)
                  passes through untouched and is never applied.
    voice_windows: [[start, end], ...] narration spans (windows_from_words)
                  — placed cues starting inside one are scaled by the
                  recipe's ducking.voiceDuck.
    plan:         a music_plan.py plan dict — placed gains scale by the
                  section intensity at the cue's time.
    duration:     film duration override (else: base doc, else events+2 s).

    Returns {"duration", "music": {style, scriptValue, note},
             "cues": [...], "report": {...}}. mix.py consumes the
    "duration"/"cues" keys directly; music is chosen in script.json, so
    "music" is an advisory for the author/agent, printed as such.
    """
    rid, rec = get_recipe(recipe)
    duck = rec.get('ducking') or {}
    voice_duck = float(duck.get('voiceDuck', 1.0))
    bus_ceiling = float(duck.get('busCeiling', 1.0))
    sfx_scale = float(duck.get('sfxScale', 1.0))
    rules = rec['rules']

    base_doc = base_cues if isinstance(base_cues, dict) else None
    base_list = (base_doc or {}).get('cues') if base_doc else \
        (base_cues if isinstance(base_cues, list) else [])
    dur = _resolve_duration(duration, base_doc, events)

    # ---- base cues: pass through, vocabulary-validated (never skipped)
    base = []
    for c in base_list or []:
        if c.get('type') not in FX_LEVEL_DB:
            raise RecipeError(
                f'base cue at t={c.get("t")!r} has unknown type '
                f'{c.get("type")!r} — mix.py would skip it silently; '
                + _valid_fx_msg())
        nc = {'t': float(c['t']), 'type': c['type']}
        if c.get('gain') is not None:
            nc['gain'] = float(c['gain'])
        if c.get('dur') is not None:
            nc['dur'] = float(c['dur'])
        if c.get('pan') is not None:
            nc['pan'] = float(c['pan'])
        if c.get('dist') is not None:
            # RESERVED (see header): pass through untouched, never
            # applied; validated only for shape (number, metres, > 0).
            try:
                _dist = float(c['dist'])
            except (TypeError, ValueError):
                raise RecipeError(
                    f'base cue at t={c.get("t")!r} has non-numeric '
                    f'reserved "dist" {c["dist"]!r} — number, metres, > 0')
            if isinstance(c['dist'], bool) or not _dist > 0:
                raise RecipeError(
                    f'base cue at t={c.get("t")!r} has reserved "dist" '
                    f'{c["dist"]!r} — number, metres, > 0')
            nc['dist'] = _dist
        nc['_dur_eff'] = float(c.get('dur') or FX_DURATION[c['type']])
        base.append(nc)

    # ---- pulses: deterministic ambience grid (needs a duration)
    placed = []
    pulses = rec.get('pulses') or []
    if pulses and dur <= 0:
        raise RecipeError(
            f'recipe {rid}: pulse rules need a film duration (pass '
            'duration=, base_cues with a duration, or events)')
    for pulse in pulses:
        start = float(pulse.get('from', 0.0))
        until = float(pulse.get('until', dur))
        k = 0
        while True:
            t = start + k * float(pulse['every'])
            if t >= min(until, dur) or t >= dur:
                break
            g = float(pulse.get('gain', 1.0)) * sfx_scale \
                * _intensity_at(plan, t)
            if _in_windows(t, voice_windows):
                g *= voice_duck
            nc = {'t': t, 'type': pulse['fx'], 'gain': g,
                  '_dur_eff': float(pulse.get('dur')
                                    or FX_DURATION[pulse['fx']])}
            if pulse.get('dur') is not None:
                nc['dur'] = float(pulse['dur'])
            placed.append(nc)
            k += 1

    # ---- events -> rule placements
    unmapped = []
    for ev in events or []:
        name = ev.get('cue')
        t_ev = float(ev['t'])
        rule = rules.get(name)
        if rule is None:
            if name in FX_LEVEL_DB:
                rule = {'fx': name, 'gain': 1.0, 'offset': 0.0}
            else:
                unmapped.append(name)
                continue
        fx = rule['fx']
        t = t_ev + float(rule.get('offset', 0.0))
        if t < 0:
            t = 0.0
        g = float(rule.get('gain', 1.0)) * float(ev.get('gain', 1.0)) \
            * sfx_scale * _intensity_at(plan, t)
        if _in_windows(t, voice_windows):
            g *= voice_duck
        cue_dur = rule.get('dur', ev.get('dur'))
        env = rule.get('envelope')
        if env is not None:
            d = float(cue_dur or FX_DURATION[fx])
            for sub in _expand_envelope(fx, t, d, g, env):
                sub['_dur_eff'] = sub['dur']
                placed.append(sub)
        else:
            nc = {'t': t, 'type': fx, 'gain': g,
                  '_dur_eff': float(cue_dur or FX_DURATION[fx])}
            if cue_dur is not None:
                nc['dur'] = float(cue_dur)
            if rule.get('pan') is not None:
                nc['pan'] = float(rule['pan'])
            placed.append(nc)
    if unmapped:
        raise RecipeError(
            f'recipe {rid}: no rule for clip event(s) '
            + ', '.join(sorted(set(unmapped)))
            + f' — the recipe maps: {", ".join(sorted(rules))}; an event '
            'may also name an FX directly — ' + _valid_fx_msg())

    # ---- bus ceiling: base cues are the author's (never silently
    # trimmed); placed cues are ours, so a uniform deterministic trim of
    # the placed set restores the ceiling where they collide.
    edges = set()
    for c in placed + base:
        edges.add(c['t'])
        edges.add(c['t'] + c['_dur_eff'])
    pts = sorted(edges)
    trim = 1.0
    worst_base = worst_total = 0.0
    for a, b in zip(pts, pts[1:]):
        mid = (a + b) / 2.0
        tb = sum(_cue_peak(c) for c in base
                 if c['t'] <= mid < c['t'] + c['_dur_eff'])
        tp = sum(_cue_peak(c) for c in placed
                 if c['t'] <= mid < c['t'] + c['_dur_eff'])
        worst_base = max(worst_base, tb)
        worst_total = max(worst_total, tb + tp)
        if tb > bus_ceiling + 1e-9:
            raise RecipeError(
                f'base cues alone peak at {tb:.3f} > bus ceiling '
                f'{bus_ceiling} near t={mid:.2f} — fix the author cues; '
                'the builder never trims cues it did not place')
        if tp > 0 and tb + tp > bus_ceiling:
            trim = min(trim, (bus_ceiling - tb) / tp)
    if trim < 1.0:
        for c in placed:
            c['gain'] = c['gain'] * trim

    # ---- emit: strip internals, round, sort (total order = determinism)
    def emit(c, origin):
        out = {'t': _r4(c['t']), 'type': c['type']}
        if c.get('gain') is not None:
            out['gain'] = _r4(c['gain'])
        if c.get('dur') is not None:
            out['dur'] = _r4(c['dur'])
        if c.get('pan') is not None:
            out['pan'] = _r4(c['pan'])
        if c.get('dist') is not None:
            out['dist'] = _r4(c['dist'])
        out['_origin'] = origin
        return out

    merged = [emit(c, 'base') for c in base] + \
        [emit(c, 'recipe') for c in placed]
    merged.sort(key=lambda c: (c['t'], c['type'], c['_origin']))
    report = {
        'recipe': rid,
        'placed': len(placed),
        'base': len(base),
        'busCeiling': bus_ceiling,
        'busPeakBeforeTrim': _r4(worst_total),
        'busTrim': _r4(trim),
    }
    cues = [{k: v for k, v in c.items() if k != '_origin'} for c in merged]
    style = rec['music']['style']
    return {
        'duration': _r4(dur),
        'music': {
            'style': style,
            'scriptValue': style,
            'note': 'mix.py reads music from script.json "music", not '
                    'from cues.json — set script.json music to '
                    f'"{style}" to use this recipe\'s score. Loudness '
                    '(-14 LUFS / TP -1) and music ducking stay mix.py\'s.',
        },
        'cues': cues,
        'report': report,
    }


# ----------------------------------------------------------------------- CLI
def _load_json_arg(path, what):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        print(f'audio_recipes.py: cannot read {what} {path} '
              f'({type(e).__name__}: {e})')
        sys.exit(2)


def main(argv):
    if len(argv) < 2 or argv[1] in ('-h', '--help'):
        print(__doc__)
        return 0
    cmd = argv[1]
    if cmd == 'list':
        for rid, rec in sorted(RECIPES.items()):
            print(f'{rid:14s} music={rec["music"]["style"]:8s} '
                  f'rules={len(rec["rules"]):2d} '
                  f'pulses={len(rec.get("pulses") or [])} — {rec["name"]}')
        return 0
    if cmd == 'validate':
        ids = validate_all()
        print(f'audio_recipes: {len(ids)} recipes valid: '
              + ', '.join(ids))
        return 0
    if cmd == 'build':
        if len(argv) < 4:
            print('usage: audio_recipes.py build RECIPE EVENTS.json '
                  '[--cues CUES.json] [--words WORDS.json] '
                  '[--plan PLAN.json] [-o OUT.json]')
            return 2
        rid, events_path = argv[2], argv[3]
        opts = argv[4:]
        base = words = plan = None
        out_path = None
        i = 0
        while i < len(opts):
            if opts[i] == '--cues':
                base = _load_json_arg(opts[i + 1], 'cues'); i += 2
            elif opts[i] == '--words':
                words = _load_json_arg(opts[i + 1], 'words'); i += 2
            elif opts[i] == '--plan':
                plan = _load_json_arg(opts[i + 1], 'plan'); i += 2
            elif opts[i] == '-o':
                out_path = opts[i + 1]; i += 2
            else:
                print(f'audio_recipes.py: unknown option {opts[i]!r}')
                return 2
        events = _load_json_arg(events_path, 'events')
        if isinstance(events, dict):
            events = events.get('events') or events.get('cues') or []
        windows = windows_from_words(words) if words else None
        try:
            result = build_cues(rid, events, base_cues=base,
                                voice_windows=windows, plan=plan)
        except RecipeError as e:
            print(f'audio_recipes.py: {e}')
            return 1
        text = json.dumps(result, indent=1)
        if out_path:
            with open(out_path, 'w', encoding='utf-8') as f:
                f.write(text + '\n')
            print(f'audio_recipes: {rid} -> {out_path} '
                  f'({result["report"]["placed"]} placed, '
                  f'{result["report"]["base"]} base, '
                  f'bus trim {result["report"]["busTrim"]})')
        else:
            print(text)
        return 0
    print(f'audio_recipes.py: unknown command {cmd!r} (list|validate|build)')
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
