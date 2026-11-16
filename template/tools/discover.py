#!/usr/bin/env python3
"""discover.py — the Tall Tale discovery system (Agent 04, v6 Phase 5).

Answers the questions an agent actually asks before building anything:

  need "<plain words>"     ranked catalog items for a need, each with WHY it
                           matched (which terms, which fields, direct or via
                           synonym). Deterministic, explainable scoring.
  plan "<story sentence>"  decompose a story beat into needs (the p0-04 slot
                           grammar: character / acting / locomotion /
                           transition / reaction / gaze / secondary /
                           interaction / set / camera) and verdict each one
                           FOUND / PARTIAL / MISSING against the catalog —
                           the p0-04 audit scorecard, mechanized.
  check <item-id>          does the item exist? Its params, timing,
                           requires — and what each requirement resolves to
                           (provider items, stage capabilities, dangling
                           refs). Accepts `id` or `kind:id`. A bare id
                           shared across kinds (stamp, kid, adult) prints
                           ALL matches before detailing the first.
  coverage "<request>"     the Rule-4 gate other agents run before creating
                           anything: exit 0 when every decomposed need
                           exists, exit 1 listing the gaps. PARTIAL needs
                           (composition/prose-only evidence) are listed as
                           advisories; --strict fails on them too.

The catalog is library/index.json (merged) PLUS any unmerged registration
fragments (reg-*.json) — mid-wave, an agent's catalog includes items whose
seats have landed but the integrator has not merged yet. On an id collision
the merged index wins. Fragments are EXPLICIT-ONLY (v7 P0, D2): they load
only when requested via --reg-dir DIR (repeatable) or $TALL_TALE_REG_DIR;
there is no auto-discovery, so the catalog no longer depends on how the
tool was invoked. --no-fragments forces the merged index only.

The index itself is found through the shared skill-root resolver
(tools/skill_root.py): --skill flag, else $TALL_TALE_SKILL, else $SKILL,
else a marker walk-up from this file / the cwd, else the scaffold stamp
(.tall-tale/skill-root) that scripts/new_video.sh writes into every
project — failing with every location tried named. --index PATH bypasses
resolution entirely and names the index file directly.

Stdlib only. Exit codes: 0 = answered / covered, 1 = not found / gaps,
2 = bad input. --json on every subcommand for agents to pipe.

Scoring (need): integer weights per field — id 50, name 40, tags 40,
provides 35, requires 30, kind/category 25, call 15, prose (snippet +
captionSafe) 8. Per query token an item earns its two best field scores.
A synonym hit scores the field weight -12 (equivalent) or -20 (near:
related but NOT the thing — a near hit can never make a need FOUND).
Every hit prints its evidence; there is no bare score without a reason.
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root

# =====================================================================
# DATA — the synonym table and the plan grammar. Editorial, reviewable,
# versioned with the tool. Keep entries honest: EQUIV means "the same
# need, another word"; NEAR means "related / a composition base — never
# let it satisfy a need on its own".
# =====================================================================

# term -> (equivalent synonyms, near terms). Expansion is symmetric for
# EQUIV, one-hop only (synonyms of synonyms are not expanded).
SYNONYMS = {
    "run":       (["jog", "sprint", "dash", "gallop", "race"], ["chase"]),
    "walk":      (["stroll", "stride", "gait", "amble", "wander"], []),
    "stop":      (["halt", "brake", "skid", "decelerate", "deceleration"], ["settle"]),
    "forest":    (["woods", "woodland", "jungle"], ["meadow", "trees", "grove", "garden"]),
    "surprise":  (["shock", "startle", "reaction", "react", "astonished", "amazed"], []),
    "gaze":      (["look-at", "look", "watch", "stare", "eyes"], ["glance"]),
    "happy":     (["joy", "joyful", "cheerful", "glad", "delighted"], ["laugh", "smile", "celebrate"]),
    "sad":       (["cry", "crying", "sorrow", "grief", "unhappy", "tears", "sob"], ["mourn"]),
    "angry":     (["anger", "mad", "furious", "rage", "annoyed"], []),
    "scared":    (["afraid", "fear", "frightened", "panic", "terrified"], ["tremble", "worried"]),
    "fly":       (["flight", "soar", "soaring"], ["wing"]),
    "fall":      (["trip", "tumble", "drop"], ["land"]),
    "jump":      (["leap", "hop", "bounce"], []),
    "talk":      (["speak", "speech", "dialogue", "lip-sync"], []),
    "follow":    (["track", "tracking", "pursuit"], ["chase"]),
    "notice":    (["observe", "spot", "discover", "see"], ["react"]),
    "injured":   (["hurt", "wounded", "broken"], ["help"]),
    "help":      (["rescue", "heal", "aid", "assist"], ["carry"]),
    "release":   (["free", "let-go"], ["fly"]),
    "wind":      (["gust", "breeze", "blow"], []),
    "rain":      (["storm", "shower", "precipitation"], []),
    "storm":     (["thunderstorm", "tempest"], ["rain"]),
    "hat":       (["cap", "headwear"], []),
    "fire":      (["flame", "lantern", "candle"], ["flicker"]),
    "carry":     (["hold", "lift", "pick-up"], ["grip"]),
    "throw":     (["toss", "hurl", "launch"], ["ballistic"]),
    "hide":      (["sneak", "stealth", "creep"], []),
    "sleep":     (["sleepy", "tired", "doze", "nap"], ["yawn"]),
    "think":     (["ponder", "wonder", "idea"], ["puzzled"]),
    "point":     (["indicate", "accuse"], []),
    "wave":      (["greet", "greeting", "hello"], []),
}

# Query words that name a capability token (matched against provides /
# requires). fly -> flight is the canonical case (pip_bird provides it).
CAP_ALIASES = {
    "fly": "flight", "flying": "flight", "soar": "flight",
    "wings": "wing", "ears": "ears", "tail": "tail",
    "hold": "grip", "holding": "grip", "carry": "grip",
}

# Capability vocabulary (p1-A / LIBRARY.md schema v2) — used by `check`
# to distinguish "capability with no catalog provider" (a stage/rig fact)
# from a dangling reference (a data bug).
CAP_VOCABULARY = {
    "grip", "ground-plane", "stage-3d", "words-timing", "second-character",
    "sky-staging", "tail", "ears", "hair", "scarf", "wing", "flight",
    "legs:walk", "legs:run", "standing", "lying-state", "side-lying-state",
    "wind",
    # v6 integration: synced with scripts/library_check.py CAPABILITY_VOCAB
    "legs", "stage", "seat", "water", "crossing", "gust", "waterLevel",
    "wavePhase", "cloudDrift", "lightFlicker", "sunAngle", "sunElev",
    "rainAmt", "snowAmt", "capture", "qa", "teaching",
}

# Creatures a story can ask for, with the appendages whose secondary
# motion a plan must account for (the fox's tail is a need even when the
# sentence never mentions it — p0-04 rows 1 and 7).
CREATURES = {
    "fox": ["tail", "ears"], "bird": ["wing"], "cat": ["tail", "ears"],
    "dog": ["tail", "ears"], "horse": ["tail", "ears"], "rabbit": ["ears"],
    "deer": ["ears", "tail"], "owl": ["wing"], "frog": [], "bear": ["ears"],
    "butterfly": ["wing"], "bee": ["wing"],
}

EMOTIONS = ["happy", "sad", "angry", "scared", "surprised", "afraid",
            "worried", "tired", "proud", "embarrassed", "determined",
            "suspicious", "relieved", "puzzled", "joyful", "furious"]

# gait verb (as written) -> canonical gait term for the locomotion need
GAITS = {
    "running": "run", "runs": "run", "run": "run", "jogging": "run",
    "sprinting": "run", "walking": "walk", "walks": "walk", "walk": "walk",
    "flying": "fly", "flies": "fly", "fly": "fly", "soaring": "fly",
    "swimming": "swim", "swims": "swim", "crawling": "crawl",
    "climbing": "climb", "jumping": "jump", "hopping": "hop",
    "dancing": "dance", "sneaking": "sneak", "strolling": "walk",
    "galloping": "run", "leaping": "jump",
}

PLACES = ["forest", "woods", "street", "city", "beach", "meadow",
          "mountain", "river", "desert", "snow", "underwater", "space",
          "kitchen", "school", "garden", "jungle", "village", "sea",
          "lake", "cave", "farm", "park"]

NOTICE_VERBS = ["noticing", "notices", "notice", "sees", "see", "spots",
                "spot", "spotted", "discovers", "discover", "discovered",
                "observes", "watching"]

STOPWORDS = {
    "the", "a", "an", "through", "after", "with", "and", "of", "to",
    "in", "on", "at", "by", "for", "is", "it", "its", "from", "into",
    "while", "then", "when", "who", "he", "she", "they", "his", "her",
    "their", "as", "up", "down", "out", "over", "about", "suddenly",
}

FIELD_WEIGHTS = {"id": 50, "name": 40, "tags": 40, "provides": 35,
                 "requires": 30, "category": 25, "call": 15, "prose": 8}
STRONG_FIELDS = ("id", "name", "tags", "provides", "requires", "category")
EVIDENCE_FLOOR = 3  # weakest hit that still counts as evidence: a single
# NEAR/prose hit (3 pts). Anything scoring at all came through the
# reviewed synonym table or a direct token, so it is real — if thin —
# evidence; the verdict note says exactly how thin.

# =====================================================================
# Text handling — one tiny deterministic stemmer, applied to BOTH the
# query and the catalog so comparisons are consistent. Word tokens only:
# substring matching is how v5 got `tree` inside `s**tree**t`.
# =====================================================================

def stem(w):
    if len(w) > 4 and w.endswith("ies"):
        w = w[:-3] + "y"
    elif len(w) > 5 and w.endswith("ing"):
        w = _undouble(w[:-3])
    elif len(w) > 4 and w.endswith("ed"):
        w = _undouble(w[:-2])
    elif len(w) > 3 and w.endswith("es"):
        w = w[:-2]
    elif len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        w = w[:-1]
    if len(w) > 4 and w.endswith("e"):
        w = w[:-1]
    return w

def _undouble(w):
    if len(w) >= 2 and w[-1] == w[-2] and w[-1] in "bdfgmnprt":
        return w[:-1]
    return w

def _parts(word):
    """Split one written word into sub-tokens: camel humps + separators."""
    camel = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", word)
    return [p for p in re.split(r"[^A-Za-z0-9]+", camel) if p]

def tokenize(text, keep_compounds=True):
    """Stemmed token list, order-preserved, deduped. Hyphenated compounds
    are kept whole as well as split ('look-at' -> look-at, look, at)."""
    out, seen = [], set()
    for word in str(text).split():
        cands = []
        if keep_compounds and ("-" in word or "_" in word):
            joined = re.sub(r"[^A-Za-z0-9]+", "-", word).strip("-").lower()
            if joined:
                cands.append(joined)
        cands.extend(p.lower() for p in _parts(word))
        for c in cands:
            s = stem(c)
            if s and s not in seen:
                seen.add(s)
                out.append(s)
    return out

# stemmed -> written form, for human-readable WHY lines
DISPLAY = {}
for _k, (_eq, _nr) in SYNONYMS.items():
    DISPLAY.setdefault(stem(_k), _k)
    for _w in _eq + _nr:
        DISPLAY.setdefault(stem(_w), _w)

def disp(stemmed):
    return DISPLAY.get(stemmed, stemmed)

def expand(term):
    """(equiv set, near set) of stemmed synonyms for a stemmed term."""
    equiv, near = set(), set()
    for key, (eq, nr) in SYNONYMS.items():
        k = stem(key)
        eqs = {stem(x) for x in eq}
        nrs = {stem(x) for x in nr}
        if term == k:
            equiv |= eqs
            near |= nrs
        elif term in eqs:  # symmetric for equivalents
            equiv.add(k)
            equiv |= (eqs - {term})
    equiv.discard(term)
    near.discard(term)
    near -= equiv
    return equiv, near

def query_tokens(text):
    """(stemmed, display) pairs for a query string, stopwords removed,
    order-preserved and deduped by stem."""
    out, seen = [], set()
    for word in str(text).split():
        for part in _parts(word):
            s = stem(part.lower())
            if s and s not in STOPWORDS and s not in seen:
                seen.add(s)
                out.append((s, part.lower()))
    return out

# =====================================================================
# Catalog — merged index (wins collisions) + unmerged reg fragments.
# =====================================================================

KNOWN_KINDS = {
    "set", "atmosphere", "pose", "mood", "held", "prop3d", "sfx", "music",
    "tool", "look", "shot", "motion", "character", "clip", "recipe",
    "interaction", "rig", "transition", "secondary", "doc", "example",
    "hat", "neck", "extra",
}

class Catalog:
    def __init__(self, index_path, reg_dirs):
        # v6 integration namespace ruling: items are keyed by their
        # canonical 'kind:id' ref, NOT by bare id - bare ids collide
        # across kinds (character:adult vs look:adult) and the bare-id
        # dict silently shadowed one of each pair. Item ids themselves
        # stay the exact code names; use Catalog.get() for bare-id and
        # 'kind:id' lookups alike.
        self.items = {}          # 'kind:id' -> item dict (with _source)
        self.index_count = 0
        self.frag_files = 0
        self.frag_added = 0
        self.frag_shadowed = 0
        data = json.loads(Path(index_path).read_text(encoding="utf-8"))
        for it in data.get("items", []):
            it = dict(it)
            it["_source"] = "index"
            self.items[f"{it.get('kind','?')}:{it['id']}"] = it
            self.index_count += 1
        for d in reg_dirs:
            d = Path(d)
            if not d.is_dir():
                continue
            for f in sorted(d.glob("reg-*.json")):
                try:
                    raw = json.loads(f.read_text(encoding="utf-8"))
                except Exception as exc:  # keep stdout deterministic
                    print(f"warning: skipped {f.name}: {exc}", file=sys.stderr)
                    continue
                self.frag_files += 1
                frag_items = raw if isinstance(raw, list) else raw.get("items", [])
                if isinstance(raw, dict) and "items" not in raw and "id" in raw:
                    frag_items = [raw]
                for it in frag_items:
                    if not isinstance(it, dict) or "id" not in it:
                        continue
                    key = f"{it.get('kind','?')}:{it['id']}"
                    if key in self.items:
                        self.frag_shadowed += 1
                        continue
                    it = dict(it)
                    it["_source"] = f"fragment {f.name}"
                    self.items[key] = it
                    self.frag_added += 1
        # precompute stemmed token sets per field
        for it in self.items.values():
            it["_tok"] = {
                "id": set(tokenize(it.get("id", ""))),
                "name": set(tokenize(it.get("name", ""))),
                "tags": set(tokenize(" ".join(it.get("tags") or []))),
                "category": set(tokenize(f"{it.get('kind','')} {it.get('category','')}")),
                "provides": set(tokenize(" ".join(it.get("provides") or []))),
                "requires": set(tokenize(" ".join(it.get("requires") or []))),
                "call": set(tokenize(it.get("call", ""))),
                "prose": set(tokenize(f"{it.get('snippet','')} {it.get('captionSafe','')}")),
            }
            it["_provides_raw"] = list(it.get("provides") or [])
            it["_requires_raw"] = list(it.get("requires") or [])

    def provenance(self):
        return (f"catalog: index {self.index_count} items"
                f" + fragments {self.frag_files} files"
                f" ({self.frag_added} added, {self.frag_shadowed} shadowed by index)")

    def get_all(self, token):
        """Every item matching `token`: the single item for a full
        'kind:id' ref, or ALL items sharing a bare id across kinds
        (sorted-ref order, deterministic). Cross-kind bare-id collisions
        are real catalog data (stamp = held prop + sfx cue; kid/adult =
        look preset + character) — callers must disclose them, never
        silently detail the first hit (v7 P2, b2-14 P12)."""
        if token in self.items:
            return [self.items[token]]
        if ":" not in token:
            return [self.items[key] for key in sorted(self.items)
                    if self.items[key]["id"] == token]
        return []

    def get(self, token):
        """Look up an item by canonical 'kind:id' ref or by bare id.
        Bare-id lookup scans in sorted-ref order (deterministic); a bare
        id shared by several kinds returns the first ref — callers that
        care about the kind should pass the full ref. Callers that PRINT
        a result for a human use get_all() and disclose every match."""
        found = self.get_all(token)
        return found[0] if found else None

    def providers_of(self, token):
        """Items whose provides include `token` (exact, base, or variant)."""
        base = token.split(":")[0]
        out = []
        for it in self.items.values():
            for p in it["_provides_raw"]:
                if p == token or p == base or p.startswith(base + ":"):
                    out.append(it)
                    break
        return sorted(out, key=lambda x: x["id"])

def load_catalog(args):
    # Index location: --index names the file directly; otherwise the
    # shared resolver finds the skill root (flag -> env -> marker
    # walk-up -> scaffold stamp -> fail naming every location tried).
    # The pre-v7 code used Path(__file__).parents[2], which is the
    # project's PARENT directory in a scaffolded project copy (D2).
    if args.index:
        index_path = Path(args.index)
    else:
        try:
            skill_root = resolve_skill_root(
                explicit=getattr(args, "skill", None), tool_file=__file__)
        except SkillRootError as exc:
            print(f"error: {exc}", file=sys.stderr)
            sys.exit(2)
        index_path = skill_root / "library" / "index.json"
    # Fragments are explicit-only (v7 P0, D2): --reg-dir or
    # $TALL_TALE_REG_DIR, never auto-discovered from a wave directory.
    reg_dirs = list(args.reg_dir or [])
    if not reg_dirs and not args.no_fragments:
        env = os.environ.get("TALL_TALE_REG_DIR")
        if env:
            reg_dirs = [env]
    if args.no_fragments:
        reg_dirs = []
    if not index_path.is_file():
        print(f"error: catalog index not found: {index_path}", file=sys.stderr)
        sys.exit(2)
    return Catalog(index_path, reg_dirs)

# =====================================================================
# Matching — scored, and every point of score carries its reason.
# =====================================================================

def score_item(item, qpairs):
    """Score one item against (stemmed, display) query token pairs.
    Returns (score, whys, flags) where flags record the strongest class of
    evidence: strong_direct / strong_equiv / near / weak."""
    tok = item["_tok"]
    total = 0
    whys = []
    flags = {"strong_direct": False, "strong_equiv": False,
             "near": False, "weak": False}
    for q, qd in qpairs:
        equiv, near = expand(q)
        cap = CAP_ALIASES.get(q)
        per_field = {}  # field -> (points, why)
        for field, weight in FIELD_WEIGHTS.items():
            fset = tok[field]
            if q in fset:
                per_field[field] = (weight, f"'{qd}' in {field} (direct)")
                if field in STRONG_FIELDS:
                    flags["strong_direct"] = True
                else:
                    flags["weak"] = True
                continue
            hit = next((s for s in sorted(equiv) if s in fset), None)
            if hit is not None:
                pts = max(5, weight - 12)
                per_field[field] = (pts, f"'{qd}' in {field} via synonym '{disp(hit)}' (equivalent)")
                if field in STRONG_FIELDS:
                    flags["strong_equiv"] = True
                else:
                    flags["weak"] = True
                continue
            hit = next((s for s in sorted(near) if s in fset), None)
            if hit is not None:
                pts = max(3, weight - 20)
                per_field[field] = (pts, f"'{qd}' in {field} via near term '{disp(hit)}' (related, not the thing)")
                flags["near"] = True
        if cap and field_has_capability(item, cap):
            pts = FIELD_WEIGHTS["provides"]
            if pts > per_field.get("provides", (0, ""))[0]:
                per_field["provides"] = (pts, f"'{qd}' names capability '{cap}' this item provides")
                flags["strong_direct"] = True
        if per_field:
            best = sorted(per_field.items(), key=lambda kv: -kv[1][0])[:2]
            total += sum(p for _, (p, _) in best)
            whys.extend(why for _, (_, why) in best)
    return total, whys, flags

def field_has_capability(item, cap):
    for p in item["_provides_raw"]:
        if p == cap or p.startswith(cap + ":"):
            return True
    return False

def rank(cat, query, kind_filter=None, limit=None):
    qpairs = query_tokens(query)
    scored = []
    for it in cat.items.values():
        if kind_filter and it.get("kind") != kind_filter:
            continue
        s, whys, flags = score_item(it, qpairs)
        if s > 0:
            scored.append((s, it, whys, flags))
    # ties: the more specific item first (fewer name tokens — the item
    # *about* the term beats the item that also mentions it)
    scored.sort(key=lambda r: (-r[0], len(r[1]["_tok"]["name"]),
                               r[1].get("kind", ""), r[1]["id"]))
    return scored[:limit] if limit else scored

def ref(it):
    return f"{it.get('kind','?')}:{it['id']}"

# =====================================================================
# plan — decompose a story sentence into needs, verdict each one.
# The slot grammar is p0-04 §1's scorecard, as data + small extractors.
# =====================================================================

class Need:
    def __init__(self, slot, label, key_terms, kinds, categories, gap,
                 kind_order=()):
        self.slot, self.label = slot, label
        self.key_terms = key_terms          # evidence is judged on these
        self.kinds, self.categories = kinds, categories
        self.gap = gap                      # creation-gap text when MISSING
        self.kind_order = list(kind_order) or list(kinds)
        self.sub = None                     # optional (found_a, found_b) pair

    def kind_ok(self, item):
        return item.get("kind") in self.kinds or item.get("category") in self.categories

    def kind_pref(self, item):
        k = item.get("kind")
        return self.kind_order.index(k) if k in self.kind_order else 99

def decompose(sentence):
    words = [w.strip(".,;:!?\"'()").lower() for w in sentence.split()]
    stems = [stem(w) for w in words]
    needs = []

    creature = next((w for w in words if w in CREATURES), None)
    if creature:
        needs.append(Need(
            "character", f"character: {creature}", [creature],
            {"character"}, {"character"},
            f"no character item for '{creature}' — Rule 4: parameterize an "
            "existing character, or register a new one (kind: character, "
            "with provides for its appendages)"))

    for w in words:
        if stem(w) in {stem(e) for e in EMOTIONS} or w in EMOTIONS:
            needs.append(Need(
                "acting", f"acting: {w}", [w],
                {"mood", "clip", "pose"}, {"acting", "facial"},
                f"no acting resource for '{w}' — compose from mood/pose "
                "items, or register an acting clip"))
            break

    gait = next((GAITS[w] for w in words if w in GAITS), None)
    if gait:
        needs.append(Need(
            "locomotion", f"locomotion: {gait}", [gait],
            {"clip", "motion"}, {"locomotion"},
            f"no catalogued locomotion for '{gait}' — the need is a clip "
            "(register kind: clip, category: locomotion, with timing + "
            "provides legs:*)"))

    sudden = "suddenly" in words or "sudden" in words
    if any(stem(w) == "stop" for w in words) or "halt" in words:
        label = "sudden stop" if sudden else "stop"
        needs.append(Need(
            "transition", f"transition: {label}", ["stop"],
            {"clip", "motion"}, {"transition"},
            "no stop/deceleration clip — compose from a gait clip + "
            "easing, or register a transition clip (category: transition)"))
    elif any(stem(w) == "fall" for w in words):
        needs.append(Need(
            "transition", "transition: fall", ["fall"],
            {"clip", "motion"}, {"transition", "action"},
            "no fall clip — register one (category: action/transition)"))

    notice_at = next((i for i, w in enumerate(words) if w in NOTICE_VERBS), None)
    obj = None
    if notice_at is not None:
        for w in words[notice_at + 1:]:
            if w in STOPWORDS or w in PLACES or w == creature:
                continue
            if stem(w) in {stem(e) for e in EMOTIONS}:
                continue
            obj = w
            break
    if notice_at is not None:
        needs.append(Need(
            "reaction", "reaction: surprise at noticing", ["surprise"],
            {"motion", "clip", "mood"}, {"acting", "facial"},
            "no reaction resource — a double-take (reactCue-style) must "
            "be registered before this beat can be staged",
            kind_order=("motion", "clip", "mood")))
        if obj:
            needs.append(Need(
                "gaze", f"gaze: look at the {obj}", ["gaze"],
                {"clip", "motion"}, {"facial"},
                "no gaze/look-at resource — pupils/head are hand-set per "
                "frame today; register a gaze clip (category: facial)"))
    if creature and CREATURES.get(creature):
        apps = CREATURES[creature]
        needs.append(Need(
            "secondary", f"secondary: {creature} {' + '.join(apps)}", apps,
            {"motion", "clip"}, {"secondary"},
            f"no secondary-motion resource animates {'/'.join(apps)} — "
            "register one (category: secondary; it will require the "
            "appendage capability, which the character must provide)"))
    if notice_at is not None and obj:
        n = Need("interaction", f"interaction: noticing a {obj}",
                 [obj], {"interaction", "prop3d", "held"}, {"interaction", "prop"},
                 f"no '{obj}' prop and no interaction resource — both the "
                 "object and the noticing interaction must be created "
                 "(prop registration + kind: interaction item)")
        n.sub = ("prop", "mechanism")
        needs.append(n)

    place = next((w for w in words if w in PLACES), None)
    if place:
        needs.append(Need(
            "set", f"set: {place}", [place],
            {"set"}, {"set"},
            f"no '{place}' set — compose from the nearest set + world "
            "builders, or register a new set"))

    if gait:
        needs.append(Need(
            "camera", "camera: track the moving subject", ["track", "follow"],
            {"shot"}, {"camera"},
            "no tracking/follow shot in the catalog — the camera must "
            "be hand-rigged per shot; register a camera item "
            "(category: camera)"))

    return needs

def judge(cat, need):
    """Verdict for one need: (verdict, best_item, whys, note).

    FOUND   — a slot-compatible item carries direct or equivalent-synonym
              evidence in a strong field (id/name/tags/category/provides).
    PARTIAL — something exists but not the thing itself: a composition
              base (NEAR term), prose-only evidence, or the right concept
              registered under the wrong kind.
    MISSING — no evidence at or above the floor: a creation gap."""
    if need.sub:  # interaction: prop evidence AND mechanism evidence
        prop_rank = rank(cat, need.key_terms[0])
        mech = sorted((it for it in cat.items.values()
                       if it.get("kind") == "interaction"
                       or it.get("category") == "interaction"),
                      key=lambda x: x["id"])
        prop_found = any(fl["strong_direct"] and
                         it.get("kind") in ("prop3d", "held", "prop")
                         for _, it, _, fl in prop_rank)
        prop_best = next(((s, it, w) for s, it, w, fl in prop_rank
                          if fl["strong_direct"]
                          and it.get("kind") in ("prop3d", "held", "prop")), None)
        if prop_found and mech:
            return ("FOUND", prop_best[1], prop_best[2],
                    f"prop exists and {len(mech)} interaction item(s) registered")
        if prop_found:
            return ("PARTIAL", prop_best[1], prop_best[2],
                    "the prop exists but no interaction item composes the noticing")
        if mech:
            return ("PARTIAL", mech[0], [],
                    "an interaction mechanism exists but the prop itself is missing")
        return ("MISSING", None, [], need.gap)

    scored = rank(cat, " ".join(need.key_terms))
    if not scored:
        return ("MISSING", None, [], need.gap)

    def slot_key(r):
        s, it, _, _ = r
        return (0 if need.kind_ok(it) else 1, -s, len(it["_tok"]["name"]),
                need.kind_pref(it), it.get("kind", ""), it["id"])

    found_pool = [r for r in scored
                  if need.kind_ok(r[1])
                  and (r[3]["strong_direct"] or r[3]["strong_equiv"])]
    if found_pool:
        s, it, whys, _ = sorted(found_pool, key=slot_key)[0]
        return ("FOUND", it, whys,
                "catalogued item in a slot-compatible kind, matched on "
                "id/name/tags/capability evidence")
    s, it, whys, flags = sorted(scored, key=slot_key)[0]
    if s >= EVIDENCE_FLOOR:
        strong = flags["strong_direct"] or flags["strong_equiv"]
        if not strong and flags["near"]:
            note = (f"nearest is {ref(it)} via a NEAR term — a composition "
                    "base, not the thing itself")
        elif not strong:
            note = (f"evidence for {ref(it)} is prose-only (snippet / "
                    "caption / call text) — no productized item")
        elif not need.kind_ok(it):
            note = (f"nearest evidence is {ref(it)} — a strong match, but "
                    f"registered as kind '{it.get('kind')}', not what a "
                    f"{need.slot} need consumes")
        else:
            note = f"nearest is {ref(it)} — related evidence only"
        return ("PARTIAL", it, whys, note)
    return ("MISSING", None, [], need.gap)

def run_plan(cat, sentence):
    needs = decompose(sentence)
    rows = []
    for n in needs:
        verdict, it, whys, note = judge(cat, n)
        rows.append({"slot": n.slot, "label": n.label, "verdict": verdict,
                     "item": ref(it) if it else None,
                     "why": whys, "note": note})
    counts = {v: sum(1 for r in rows if r["verdict"] == v)
              for v in ("FOUND", "PARTIAL", "MISSING")}
    return rows, counts

# =====================================================================
# Subcommands
# =====================================================================

def cmd_need(cat, args):
    scored = rank(cat, args.query, kind_filter=args.kind, limit=args.limit)
    if args.json:
        print(json.dumps({
            "catalog": cat.provenance(), "query": args.query,
            "results": [{"id": it["id"], "ref": ref(it), "kind": it.get("kind"),
                         "category": it.get("category"), "name": it.get("name"),
                         "score": s, "why": whys, "source": it["_source"]}
                        for s, it, whys, _ in scored],
        }, indent=2, sort_keys=True))
        return 0
    print(cat.provenance())
    print(f'need: "{args.query}"')
    if not scored:
        print("no matches — nothing in the catalog speaks to this need "
              "(that is an honest gap, not an error)")
        return 0
    for s, it, whys, _ in scored:
        print(f"{s:4d}  {ref(it):28s} {it.get('name','')}")
        for w in whys:
            print(f"      why: {w}")
    return 0

def cmd_plan(cat, args):
    rows, counts = run_plan(cat, args.sentence)
    if args.json:
        print(json.dumps({"catalog": cat.provenance(),
                          "sentence": args.sentence, "needs": rows,
                          "score": counts}, indent=2, sort_keys=True))
        return 0
    print(cat.provenance())
    print(f'plan: "{args.sentence}"')
    if not rows:
        print("no needs decomposed — the sentence names no character, "
              "action, place or beat this grammar recognizes")
        return 0
    for i, r in enumerate(rows, 1):
        print(f"{i:2d} {r['label']:42s} {r['verdict']:8s} {r['item'] or '—'}")
        print(f"     {r['note']}")
        for w in r["why"][:2]:
            print(f"     why: {w}")
    print(f"SCORE: FOUND {counts['FOUND']} / PARTIAL {counts['PARTIAL']} "
          f"/ MISSING {counts['MISSING']}")
    return 0

def cmd_coverage(cat, args):
    rows, counts = run_plan(cat, args.request)
    gaps = [r for r in rows if r["verdict"] == "MISSING"]
    partials = [r for r in rows if r["verdict"] == "PARTIAL"]
    ok = not gaps and rows and (not args.strict or not partials)
    if args.json:
        print(json.dumps({"catalog": cat.provenance(),
                          "request": args.request, "needs": rows,
                          "score": counts, "covered": ok},
                         indent=2, sort_keys=True))
        return 0 if ok else 1
    print(cat.provenance())
    print(f'coverage: "{args.request}"')
    if not rows:
        print("GAP: no needs could be decomposed from this request — "
              "coverage cannot be certified")
        return 1
    for r in rows:
        mark = {"FOUND": "ok  ", "PARTIAL": "part", "MISSING": "GAP "}[r["verdict"]]
        print(f"[{mark}] {r['label']:42s} {r['item'] or r['note']}")
    print(f"SCORE: FOUND {counts['FOUND']} / PARTIAL {counts['PARTIAL']} "
          f"/ MISSING {counts['MISSING']}")
    if gaps:
        print("Rule 4: the GAP lines above are what must be parameterized, "
              "extended or created — nothing else in this request needs "
              "new code.")
    if ok:
        print("COVERED — everything this request needs already exists. "
              "Do not create duplicates.")
    return 0 if ok else 1

def resolve_requirement(cat, token):
    """One requires/depends token -> human resolution lines."""
    lines = []
    # an item reference? ('kind:id' where kind is real, or a bare id)
    target = None
    if ":" in token:
        k, _, i = token.partition(":")
        if k in KNOWN_KINDS:
            target = cat.get(token)
    if target is None:
        target = cat.get(token)
    if target is not None:
        lines.append(f"-> item {ref(target)} — {target.get('name','')} (exists)")
        return lines
    if ":" in token and token.partition(":")[0] in KNOWN_KINDS:
        lines.append(f"-> DANGLING item ref '{token}' — no such catalog item")
        return lines
    providers = cat.providers_of(token)
    if providers:
        for p in providers[:6]:
            lines.append(f"-> capability provided by {ref(p)} — {p.get('name','')}")
        if len(providers) > 6:
            lines.append(f"-> … and {len(providers) - 6} more provider(s)")
        return lines
    base = token.split(":")[0]
    if base in CAP_VOCABULARY or token in CAP_VOCABULARY:
        lines.append(f"-> capability '{token}' — no catalog item provides it; "
                     "it is a stage/rig fact supplied at staging time")
    else:
        lines.append(f"-> '{token}' — not an item, not a known capability: "
                     "unresolved (possible data bug)")
    return lines

def cmd_check(cat, args):
    raw = args.item_id
    matches = cat.get_all(raw)
    item = matches[0] if matches else None
    # Cross-kind bare-id collision (stamp / kid / adult): disclose ALL
    # matches, never silently detail the first hit (v7 P2, b2-14 P12).
    ambiguous = [ref(m) for m in matches] \
        if (":" not in raw and len(matches) > 1) else []
    if item is None:
        scored = rank(cat, raw.replace(":", " "), limit=3)
        if args.json:
            print(json.dumps({"found": False, "query": raw,
                              "suggestions": [ref(it) for _, it, _, _ in scored]},
                             indent=2, sort_keys=True))
        else:
            print(f"NOT FOUND: {raw}")
            for _, it, _, _ in scored:
                print(f"  did you mean {ref(it)} — {it.get('name','')}?")
        return 1
    reqs = item["_requires_raw"]
    deps = list(item.get("depends") or [])
    comp = list(item.get("composesWith") or [])
    if args.json:
        print(json.dumps({
            "found": True, "id": item["id"], "ref": ref(item),
            "matches": [ref(m) for m in matches], "ambiguous": ambiguous,
            "kind": item.get("kind"), "category": item.get("category"),
            "name": item.get("name"), "source": item["_source"],
            "since": item.get("since"), "optIn": item.get("optIn"),
            "call": item.get("call"), "file": item.get("file"),
            "params": item.get("params") or [], "timing": item.get("timing"),
            "requires": reqs, "provides": item["_provides_raw"],
            "depends": deps, "composesWith": comp,
            "requires_resolution": {t: resolve_requirement(cat, t) for t in reqs},
        }, indent=2, sort_keys=True))
        return 0
    if ambiguous:
        print(f"AMBIGUOUS: bare id '{raw}' matches {len(matches)} items "
              f"across kinds:")
        for m in matches:
            print(f"  - {ref(m)} — {m.get('name','')}")
        print(f"  detailing {ref(item)} (first in sorted-ref order) — "
              f"pass a full kind:id to inspect another match")
    print(f"{ref(item)} — {item.get('name','')}")
    print(f"  source: {item['_source']}   since: {item.get('since','?')}   "
          f"optIn: {item.get('optIn')}   file: {item.get('file','?')}")
    if item.get("category"):
        print(f"  category: {item['category']}")
    print(f"  call: {item.get('call','')}")
    params = item.get("params") or []
    if params:
        print("  params:")
        for p in params:
            extra = f" [{p['range'][0]}..{p['range'][1]}]" if p.get("range") else ""
            unit = f" {p['unit']}" if p.get("unit") else ""
            print(f"    {p.get('name')}: {p.get('type','?')} = "
                  f"{json.dumps(p.get('default'))}{unit}{extra}")
    else:
        print("  params: none recorded (v1 item — parameters live in the call string)")
    timing = item.get("timing")
    if timing:
        print(f"  timing: mode={timing.get('mode')} seconds={timing.get('seconds')} "
              f"loop={timing.get('loop')}")
    else:
        print("  timing: not recorded (v1 item)")
    if item["_provides_raw"]:
        print(f"  provides: {', '.join(item['_provides_raw'])}")
    if reqs:
        print("  requires:")
        for t in reqs:
            for line in resolve_requirement(cat, t):
                print(f"    {t} {line}")
    else:
        print("  requires: none")
    for label, refs_ in (("depends", deps), ("composesWith", comp)):
        if refs_:
            print(f"  {label}:")
            for t in refs_:
                for line in resolve_requirement(cat, t):
                    print(f"    {t} {line}")
    return 0

def main(argv=None):
    ap = argparse.ArgumentParser(prog="discover.py",
                                 description="Tall Tale library discovery")
    ap.add_argument("--index", help="catalog index.json (default: resolved skill library/index.json)")
    ap.add_argument("--skill",
                    help="skill root holding library/index.json (resolver step 1; "
                         "else $TALL_TALE_SKILL / $SKILL / walk-up / scaffold stamp)")
    ap.add_argument("--reg-dir", action="append",
                    help="registration fragment directory (repeatable; fragments are "
                         "explicit-only — no auto-discovery)")
    ap.add_argument("--no-fragments", action="store_true",
                    help="merged index only — the v5 view of the catalog")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("need", help="ranked items for a plain-words need")
    p.add_argument("query")
    p.add_argument("--kind", help="restrict to one kind")
    p.add_argument("--limit", type=int, default=10)
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("plan", help="decompose a story sentence into needs + verdicts")
    p.add_argument("sentence")
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("check", help="inspect one item + resolve its requirements")
    p.add_argument("item_id")
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("coverage", help="Rule-4 gate: exit 1 listing gaps")
    p.add_argument("request")
    p.add_argument("--strict", action="store_true",
                   help="PARTIAL needs also fail the gate")
    p.add_argument("--json", action="store_true")

    args = ap.parse_args(argv)
    cat = load_catalog(args)
    return {"need": cmd_need, "plan": cmd_plan, "check": cmd_check,
            "coverage": cmd_coverage}[args.cmd](cat, args)

if __name__ == "__main__":
    sys.exit(main())
