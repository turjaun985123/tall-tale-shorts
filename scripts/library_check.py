#!/usr/bin/env python3
"""Validate library/index.json against the code on disk. (schema v2)

Every registered item must (a) carry all 8 required fields (id, kind, name,
snippet, captionSafe, preview, optIn, since) plus file + call, (b) have a
non-empty snippet, and (c) actually EXIST in the file it names - an export,
a record key, a PROPS key, an FX cue, a music generator, or a tool file.

Preview rule (v5, Phase 3): every preview path follows the ONE convention
library/previews/<kind>-<id>.jpg (the name castsheet writes). VISUAL kinds
(set, atmosphere, pose, mood, look, held, prop3d, shot, motion) owe a real
render file; NON-VISUAL kinds (sfx, music, tool) are EXEMPT - no file is
owed and they are reported as exempt, never as pending. The check prints
an honest census (rendered / exempt / pending, pending listed) and fails
on convention drift or a zero-byte "render".

Preview exemption by ruling (R-A6): a VISUAL item with no meaningful
still frame (a validator, an easing curve, a scalar/solver substrate -
an item that returns data, not a staged frame) may be exempted PER ITEM
through library/preview-exemptions.json: {"version": 1, "exemptions":
[{"kind": ..., "id": ..., "previewExempt": "<reason>"}, ...]}. The
reason must be a non-empty string; an empty/missing reason, an entry
naming a nonexistent item, a duplicate entry, or any kind-level /
wildcard entry FAILS the check. Exempt-with-reason items are counted
separately in the census and never as pending, so they do not fail
--strict-previews. Exempting an item that HAS a rendered preview warns
(the item is counted as rendered; the exemption is moot). This extends
the kind-level EXEMPT_KINDS census below - it does not replace it, and
it never applies by kind.

SCHEMA v2 (v6 Phase 1, Agent 03's spec): the catalog file carries a
top-level "version" (1 or 2; anything else fails). All v1 fields stay
required and unchanged. v2 adds OPTIONAL fields (category, tags, params,
rigs, requires, provides, depends, composesWith, timing, rootMotion,
transitions, previewSheet, previewClip, tests, deprecated, optInSwitch -
see library/schemas/library-item.schema.json and LIBRARY.md). Checks for
them fire only when a field is present, EXCEPT the phase-in rule: items
with since >= "6.0" must carry category + timing, and params when their
signature has parameters. Legacy items (since < "6.0") with zero v2 fields
are valid - a coverage census reports migration progress, never a failure.
METADATA SINGLE SOURCE OF TRUTH (v7 P2, Seat 8): library/index.json is
the ONLY catalog metadata. The former in-code LibraryItemMeta system
(the *_LIBRARY meta arrays in poses.ts / toon.ts / looks.ts) is RETIRED
- removed, not mirrored - because no consumer ever read it (discovery,
preview generation and this check all read the index) while it covered
only 63 of 501 items. What the code still owns is EXISTENCE: the code
registries (POSES keys, the Mood / HatKind / NeckKind unions, the
EXTRAS list, LOOK_PRESETS keys). Check 13 below GATES index <-> registry
agreement for those six families in both directions, and fails if the
retired meta system reappears in template/src.

  scripts/py scripts/library_check.py [--verbose] [--strict-previews]

--strict-previews turns pending VISUAL previews into failures (Agent 30's
release gate); default mode keeps them census-only.

Exit 0 = catalog in sync (LIBRARY OK), 1 = drift or malformed catalog.
Standard library only; reads only; no captures.
"""
import ast
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
INDEX = SKILL / "library" / "index.json"
EXEMPTIONS = SKILL / "library" / "preview-exemptions.json"   # R-A6 per-item previewExempt sidecar (optional; absent file = no per-item exemptions)
REQUIRED = ["id", "kind", "name", "snippet", "captionSafe", "preview", "optIn", "since"]
KINDS = {"set", "atmosphere", "pose", "mood", "held", "prop3d", "sfx", "music", "tool",
         "shot", "look", "motion",
         # v6 integration (Agent 01 merge seat): the Phase 2-4 kinds land
         # with their existence idioms in exists() below.
         "clip", "character", "doc", "recipe", "example",
         # v7 P2 (Seat 8): the hat/neck/extra kinds land with their
         # existence idioms in exists() below (the HatKind / NeckKind
         # unions and the EXTRAS list in toon.ts) - the 22 items the
         # retired in-code meta rows carried were undiscoverable until
         # they were indexed here.
         "hat", "neck", "extra"}
VISUAL_KINDS = {"set", "atmosphere", "pose", "mood", "look", "held", "prop3d",
                "shot", "motion", "clip", "character", "hat", "neck", "extra"}
EXEMPT_KINDS = {"sfx", "music", "tool", "doc", "recipe", "example"}   # non-visual: no preview file owed

# ---- schema v2 vocabularies (mirror library/schemas/library-item.schema.json;
# ---- the prose source of truth is LIBRARY.md "schema (v2)") ----
CATEGORIES = {"character", "rig", "pose", "clip", "locomotion", "transition",
              "gesture", "acting", "facial", "secondary", "env-animation", "prop",
              "interaction", "camera", "lighting", "atmosphere", "set", "sfx",
              "music", "recipe", "tool",
              # v6 integration additions: the brief §4 shelves the Phase 2-4
              # seats actually filed under, plus 'qa' (Agent 27's tools).
              "body-mechanics", "action", "movement", "physics", "dialogue",
              "audio", "qa"}
PARAM_TYPES = {"number", "string", "boolean", "enum", "vec3", "object"}
# kinds whose id is a callable with a real signature (params reality check)
PARAM_KINDS = {"set", "prop3d", "shot", "motion", "clip", "recipe"}
# capability vocabulary: a token is a base, optionally with a ":variant"
# suffix ("ears:fox"); the base must be in this set (LIBRARY.md publishes it)
CAPABILITY_VOCAB = {"grip", "ground-plane", "stage-3d", "words-timing",
                    "second-character", "sky-staging",
                    "tail", "ears", "hair", "scarf",
                    # v6 integration: 'wing'/'flight' are the Phase 1
                    # contract tokens (Pip); the rest are the channel/state
                    # tokens the Phase 2-4 seats genuinely provide/require
                    # (env-anim channels, body states, tooling capabilities)
                    # - recorded in the merge ledger, LIBRARY.md updated.
                    "wing", "flight",
                    "legs", "lying-state", "side-lying-state", "standing",
                    "stage", "seat", "water", "crossing", "wind", "gust",
                    "waterLevel", "wavePhase", "cloudDrift", "lightFlicker",
                    "sunAngle", "sunElev", "rainAmt", "snowAmt",
                    "capture", "qa", "teaching"}
RIG_REGISTRY = {"toon", "toon:kid", "toon:adult", "toon:tall", "toon:elder",
                "toon:stocky"}
TIMING_MODES = {"state", "track", "oneshot", "loop"}
ROOT_MOTIONS = {"none", "inplace", "external"}
NO_EXTERNAL_KINDS = {"pose", "mood", "look"}   # static bundles make no root motion
TRANSITION_KINDS = {"cut", "blend"}
# kinds with a defined area doc (LIBRARY.md area map); other kinds are
# exempt from the area-doc check because no area doc owns them yet
AREA_DOCS = {"set": "worlds.md", "prop3d": "worlds.md", "atmosphere": "worlds.md",
             "held": "worlds.md", "pose": "acting.md", "mood": "acting.md",
             "look": "acting.md", "motion": "acting.md", "shot": "cameras.md",
             "hat": "acting.md", "neck": "acting.md", "extra": "acting.md"}
V2_FIELDS = ["category", "tags", "params", "rigs", "requires", "provides",
             "depends", "composesWith", "timing", "rootMotion", "transitions",
             "previewSheet", "previewClip", "tests", "deprecated", "optInSwitch"]


def type_line(src, type_name):
    m = re.search(rf"export type {type_name}\s*=([^;]+);", src)
    return m.group(1) if m else ""


def fx_cues(mix_path):
    tree = ast.parse(mix_path.read_text())
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "FX":
            return {kw.arg for kw in node.value.keywords}
    return set()


def call_head(item):
    """The first identifier of the item's `call` string - the real exported
    name when the catalog id is a data-level name (e.g. clip id
    'idle_breathe' -> call head 'idleBreatheClip')."""
    m = re.match(r"\s*([A-Za-z_]\w*)", item.get("call", ""))
    return m.group(1) if m else ""


def exported(src, name):
    """Is `name` an exported function or const in this source?"""
    return re.search(rf"export (function|const) {re.escape(name)}\b", src) is not None


def record_key_in(src, i):
    """Is `i` a key of ANY `export const <RECORD>` object literal in src?
    (v6: held items live in PROPS, PROPS2, BUTTERFLY_PAINTERS, ... - the
    v1 idiom searched only the PROPS block.)"""
    for m in re.finditer(r"export const \w+[^=]*=\s*\{", src):
        j = m.end()
        k = src.find("\n}", j)
        block = src[j:k if k >= 0 else len(src)]
        if re.search(rf"^\s*{re.escape(i)}\s*:", block, re.M):
            return True
    return False


def exists(item, cache):
    """Does item['id'] exist in item['file'], per its kind's idiom?"""
    kind, i, rel = item["kind"], item["id"], item.get("file", "")
    path = SKILL / rel
    if kind == "tool":
        return path.is_file() and path.stat().st_size > 0
    if not path.is_file():
        return False
    if rel not in cache:
        cache[rel] = path.read_text()
    src = cache[rel]
    if kind in ("doc", "example"):
        # the file IS the item (a reference doc / a worked example project)
        return path.stat().st_size > 0
    if kind == "character":
        # a CharacterDef literal in the registry: id: '<id>'
        return re.search(rf"id:\s*'{re.escape(i)}'", src) is not None
    if kind in ("clip", "recipe"):
        # a clip/recipe exists as: an exported function of its own name, a
        # key in an exported record (CLIPS / RECIPES / pair-recipe table),
        # a ClipDef/RecipeDef literal (id: '<id>'), or - when the catalog id
        # is the data name - via its call head being an exported symbol.
        if re.search(rf"export function {re.escape(i)}\s*\(", src):
            return True
        if record_key_in(src, i):
            return True
        if re.search(rf"['\"]{re.escape(i)}['\"]\s*:", src):
            return True
        if re.search(rf"id:\s*'{re.escape(i)}'", src):
            return True
        head = call_head(item)
        return bool(head) and head != i and exported(src, head)
    if kind in ("set", "prop3d", "shot", "motion"):
        if re.search(rf"export function {re.escape(i)}\s*\(", src) is not None:
            return True
        if kind == "motion":
            # motion helpers also ship as exported consts (spring/director
            # factories) and under a call-head name (followPath & friends)
            if re.search(rf"export const {re.escape(i)}\b", src):
                return True
            head = call_head(item)
            return bool(head) and head != i and exported(src, head)
        return False
    if kind == "atmosphere":
        return f"'{i}'" in type_line(src, "AtmosphereName")
    if kind in ("pose", "look"):
        return re.search(rf"^  {re.escape(i)}:", src, re.M) is not None
    if kind == "mood":
        return f"'{i}'" in type_line(src, "Mood")
    if kind == "hat":
        return f"'{i}'" in type_line(src, "HatKind")
    if kind == "neck":
        return f"'{i}'" in type_line(src, "NeckKind")
    if kind == "extra":
        m = re.search(r"export const EXTRAS:\s*readonly string\[\] = \[([^\]]*)\]", src)
        return bool(m) and f"'{i}'" in m.group(1)
    if kind == "held":
        return record_key_in(src, i)
    if kind == "sfx":
        if "fx" not in cache:
            cache["fx"] = fx_cues(path)
        return i in cache["fx"]
    if kind == "music":
        return re.search(rf"def music_{re.escape(i)}\s*\(", src) is not None
    return False


# --------------------------------------------------------------------------
# schema v2 helpers
# --------------------------------------------------------------------------

def since_tuple(s):
    m = re.match(r"^(\d+)\.(\d+)$", str(s))
    return (int(m.group(1)), int(m.group(2))) if m else None


def since_gte(s, want):
    a, b = since_tuple(s), since_tuple(want)
    return a is not None and b is not None and a >= b


def signature_args(item, cache):
    """The argument list text of `export function <id>(...)` in item['file'],
    or '' when the id is not a plain exported function."""
    rel = item.get("file", "")
    path = SKILL / rel
    if not path.is_file():
        return ""
    if rel not in cache:
        cache[rel] = path.read_text()
    src = cache[rel]
    m = re.search(rf"export function {re.escape(item.get('id', ''))}\s*\(", src)
    if not m:
        return ""
    depth, start = 1, m.end()
    for j in range(start, len(src)):
        if src[j] == "(":
            depth += 1
        elif src[j] == ")":
            depth -= 1
            if depth == 0:
                return src[start:j]
    return ""


def type_block(src, type_name, _depth=0):
    """The declaration block of `export interface|type <type_name>` in src,
    plus (one level) the block of any interface it `extends` - fields of a
    Params interface routinely live in its base (FallParams & friends)."""
    m = re.search(rf"export (interface|type) {re.escape(type_name)}\b", src) or \
        re.search(rf"^(interface|type) {re.escape(type_name)}\b", src, re.M)
    if not m:
        return ""
    j = src.find("{", m.end())
    if j < 0:
        return src[m.start():m.start() + 400]
    depth = 0
    block = src[m.start():]
    for k in range(j, len(src)):
        if src[k] == "{":
            depth += 1
        elif src[k] == "}":
            depth -= 1
            if depth == 0:
                block = src[m.start():k + 1]
                break
    if _depth == 0:
        em = re.search(r"extends\s+([A-Z]\w*)", src[m.start():j])
        if em:
            block += " " + type_block(src, em.group(1), 1)
    return block


def param_haystack(item, cache):
    """Everything a param name may legitimately be declared in: the item's
    call string, the signature of `id`, the signature of the call head
    (when the id is a data name), any Params-interface those signatures
    reference, and the item's own def literal (ClipDef `params: {...}`
    sits right after `id: '<id>'`). A name absent from ALL of these is an
    invented parameter."""
    rel = item.get("file", "")
    path = SKILL / rel
    if not path.is_file():
        return item.get("call", "")
    if rel not in cache:
        cache[rel] = path.read_text()
    src = cache[rel]
    parts = [item.get("call", ""), signature_args(item, cache)]
    head = call_head(item)
    if head and head != item.get("id"):
        fake = dict(item, id=head)
        parts.append(signature_args(fake, cache))
    sig_text = " ".join(parts)
    for tname in set(re.findall(r"\b([A-Z]\w*(?:Params|Options|Opts))\b", sig_text)):
        parts.append(type_block(src, tname))
    j = src.find(f"id: '{item.get('id', '')}'")
    if j >= 0:
        parts.append(src[j:j + 1200])
    # shared def builders (posePulseDef & friends) declare the params of
    # every def they build in `params: {...}` records; a name declared in
    # ANY such record in the item's own module is a real module param.
    parts.extend(re.findall(r"params:\s*\{([^}]*)\}", src))
    return " ".join(parts)


def call_has_params(call):
    """Does the item's `call` shape declare parameters (beyond a leading
    engine handle `E`, which every world builder takes)?"""
    m = re.search(r"\((.*)\)", call or "", re.S)
    if not m:
        return False
    inner = re.sub(r"^\s*E\b\s*,?", "", m.group(1))
    return bool(re.search(r"[A-Za-z_]", inner))


def cap_token_ok(tok):
    return isinstance(tok, str) and tok.split(":", 1)[0] in CAPABILITY_VOCAB


def find_cycles(graph):
    """graph: node -> [node]. Returns a list of cycles, each a node list."""
    WHITE, GRAY, BLACK = 0, 1, 2
    color = {n: WHITE for n in graph}
    cycles, stack = [], []

    def dfs(u):
        color[u] = GRAY
        stack.append(u)
        for v in graph.get(u, []):
            if v not in color:
                continue
            if color[v] == GRAY:
                cycles.append(stack[stack.index(v):] + [v])
            elif color[v] == WHITE:
                dfs(v)
        stack.pop()
        color[u] = BLACK

    for n in list(graph):
        if color[n] == WHITE:
            dfs(n)
    return cycles


def code_registries(cache):
    """Parse the CODE REGISTRIES that define existence for the six
    look/acting families: {family: set-of-bare-ids} or {family: None}
    when unparseable. These registries are runtime data (the POSES
    record, the Mood / HatKind / NeckKind unions and their HATS /
    NECKS / MOODS lists, the EXTRAS list, LOOK_PRESETS) - they are NOT
    catalog metadata; the catalog lives only in library/index.json."""
    def read(rel):
        if rel not in cache:
            p = SKILL / rel
            cache[rel] = p.read_text() if p.is_file() else ""
        return cache[rel]

    def quoted(text):
        return set(re.findall(r"'([^']+)'", text))

    fams = {}
    poses = read("template/src/core/poses.ts")
    j = poses.find("export const POSES = {")
    k = poses.find("\n}", j)
    fams["pose"] = set(re.findall(r"^  ([A-Za-z]\w*):",
                                  poses[j:k] if j >= 0 and k >= 0 else "",
                                  re.M)) or None
    toon = read("template/src/core/toon.ts")
    fams["mood"] = quoted(type_line(toon, "Mood")) or None
    fams["hat"] = quoted(type_line(toon, "HatKind")) or None
    fams["neck"] = quoted(type_line(toon, "NeckKind")) or None
    m = re.search(r"export const EXTRAS:\s*readonly string\[\] = \[([^\]]*)\]", toon)
    fams["extra"] = quoted(m.group(1)) if m else None
    looks = read("template/src/core/looks.ts")
    j = looks.find("LOOK_PRESETS")
    k = looks.find("\n}", j)
    lp = looks[j:k] if j >= 0 and k >= 0 else ""
    fams["look"] = set(re.findall(r"^  ([A-Za-z]\w*):", lp, re.M)) or None
    return fams


# The retired dual-metadata system (v7 P2, Seat 8): catalog prose lived
# in BOTH index.json and in-code meta arrays that no consumer read.
# index.json is now the single source of truth; these tokens must never
# reappear in template/src (CLIP_LIBRARY / ACTING_LIBRARY are unrelated
# runtime ClipDef registries and are NOT part of this tripwire).
RETIRED_META_TOKENS = ("LibraryItemMeta", "POSES_LIBRARY", "MOODS_LIBRARY",
                       "HATS_LIBRARY", "NECKS_LIBRARY", "EXTRAS_LIBRARY",
                       "LOOKS_LIBRARY")

# RECONCILIATION EXEMPTION (v7 post-flip reconciliation, Seat 5, finding
# rec-05 - DISCLOSED, not silent): template/src/core/library.ts is a
# types-only base-tree file (the LibraryKind / LibraryItemMeta TYPE
# definitions; it carries no registry, no runtime code, and - per the
# whole-tree consumer grep recorded in rec-05 - zero importers on the
# reconciled tree). It is retained because deleting base-tree files is a
# promotion-time decision, not a port decision. Its header prose names
# the retired arrays historically, so the token tripwire exempts this
# ONE named file; the tripwire stays armed on every other file under
# template/src, and check 13(a) above still gates all six registry
# families against the index with zero divergence allowed. If/when
# library.ts is deleted at promotion, this exemption must go with it.
TRIPWIRE_EXEMPT_FILES = {"template/src/core/library.ts"}


def metadata_gate(items, cache):
    """Check 13 - a GATE (failures, not warnings): the single source of
    truth holds. (a) For each of the six code-registry families, the
    index id set must equal the code registry id set, both directions.
    (b) The retired in-code meta system must not reappear in
    template/src (one disclosed exemption: TRIPWIRE_EXEMPT_FILES,
    rec-05). Returns (report_lines, failures)."""
    lines, fails = [], []
    fams = code_registries(cache)
    by_kind = {}
    for it in items:
        by_kind.setdefault(it.get("kind"), set()).add(it.get("id"))
    total = 0
    for fam in ("pose", "mood", "look", "hat", "neck", "extra"):
        code_ids = fams.get(fam)
        if code_ids is None:
            fails.append(f"metadata: could not parse the '{fam}' code "
                         f"registry (single-source reconciliation "
                         f"unmeasured - failing closed)")
            lines.append(f"  {fam}: UNPARSEABLE code registry")
            continue
        idx_ids = by_kind.get(fam, set())
        total += len(idx_ids)
        only_code = sorted(code_ids - idx_ids)
        only_idx = sorted(idx_ids - code_ids)
        if only_code:
            fails.append(f"metadata: {fam}: {len(only_code)} id(s) exist "
                         f"in the code registry but not in index.json "
                         f"(undiscoverable): {', '.join(only_code)}")
        if only_idx:
            fails.append(f"metadata: {fam}: {len(only_idx)} id(s) in "
                         f"index.json but not in the code registry "
                         f"(phantom catalog entries): "
                         f"{', '.join(only_idx)}")
        if not only_code and not only_idx:
            lines.append(f"  {fam}: index == code registry "
                         f"({len(idx_ids)} ids)")
    src_root = SKILL / "template" / "src"
    for p in sorted(src_root.rglob("*.ts")):
        if p.relative_to(SKILL).as_posix() in TRIPWIRE_EXEMPT_FILES:
            continue   # rec-05 disclosed exemption (see above)
        text = p.read_text()
        for tok in RETIRED_META_TOKENS:
            if tok in text:
                fails.append(f"metadata: retired dual-metadata token "
                             f"'{tok}' reappeared in "
                             f"{p.relative_to(SKILL)} - library/index.json "
                             f"is the single catalog source of truth "
                             f"(v7 P2); register the item there instead")
    lines.append(f"  retired in-code meta system: absent from template/src "
                 f"(tripwire armed on {len(RETIRED_META_TOKENS)} tokens; "
                 f"exempt: {', '.join(sorted(TRIPWIRE_EXEMPT_FILES))} - "
                 f"types-only base file, rec-05 disposition)")
    lines.append(f"  families reconciled: 6 ({total} ids, 0 divergence)")
    return lines, fails


# --------------------------------------------------------------------------

def main():
    verbose = "--verbose" in sys.argv
    strict_previews = "--strict-previews" in sys.argv
    try:
        data = json.loads(INDEX.read_text())
        items = data["items"]
    except Exception as e:
        print(f"LIBRARY FAIL: cannot read {INDEX}: {e}")
        return 1
    # --- schema version gate (check 1) ---
    version = data.get("version")
    if version not in (1, 2):
        print(f"LIBRARY FAIL: unsupported index version {version!r} (want 1 or 2)")
        return 1
    print(f"SCHEMA: index version {version} "
          f"({'v1 rules only' if version == 1 else 'v2 rules; v1 items valid unchanged'})")

    fails, pending, seen, cache = [], [], set(), {}
    rendered = exempt = 0
    exempt_with_reason = 0
    exempt_with_reason_items, exempt_warnings = [], []
    by_kind = {}
    for it in items:
        by_kind.setdefault(it.get("kind"), set()).add(it.get("id"))
    refset = {f"{k}:{i}" for k, ids in by_kind.items() for i in ids}
    dep_graph = {}
    area_texts = {}

    # --- previewExempt sidecar (R-A6): per-item, reasoned exemptions ---
    # Loaded exactly like the catalog (a JSON file under library/);
    # an absent file means no per-item exemptions (pre-R-A6 behaviour).
    exempt_reasons = {}
    if EXEMPTIONS.is_file():
        try:
            edata = json.loads(EXEMPTIONS.read_text())
            entries = edata["exemptions"]
            if edata.get("version") != 1 or not isinstance(entries, list):
                raise ValueError('want {"version": 1, "exemptions": [...]}')
        except Exception as e:
            fails.append(f"preview-exemptions: cannot read {EXEMPTIONS}: {e}")
            entries = []
        for entry in entries:
            if not isinstance(entry, dict) or \
                    not isinstance(entry.get("kind"), str) or \
                    not isinstance(entry.get("id"), str) or \
                    not entry.get("kind") or not entry.get("id"):
                fails.append(f"preview-exemptions: entry {entry!r} is not a "
                             f"per-item entry - every exemption must name "
                             f"exactly one 'kind' and one 'id' (kind-level "
                             f"exemptions are not accepted, R-A6)")
                continue
            ekind, eid = entry["kind"], entry["id"]
            etag = f"{ekind}:{eid}"
            if "*" in ekind or "?" in ekind or "*" in eid or "?" in eid:
                fails.append(f"preview-exemptions: {etag}: wildcard "
                             f"exemptions are not accepted - exemptions are "
                             f"per-item only (R-A6)")
                continue
            reason = entry.get("previewExempt")
            if not isinstance(reason, str) or not reason.strip():
                fails.append(f"preview-exemptions: {etag}: 'previewExempt' "
                             f"reason is empty or missing - an exemption "
                             f"without a reason is not accepted (R-A6)")
                continue
            if set(entry) != {"kind", "id", "previewExempt"}:
                fails.append(f"preview-exemptions: {etag}: entry keys must "
                             f"be exactly 'kind', 'id', 'previewExempt' "
                             f"(got {sorted(entry)})")
                continue
            if (ekind, eid) in exempt_reasons:
                fails.append(f"preview-exemptions: {etag}: duplicate "
                             f"exemption entry")
                continue
            if etag not in refset:
                fails.append(f"preview-exemptions: {etag}: exempted item "
                             f"does not exist in the catalog")
                continue
            if ekind in EXEMPT_KINDS:
                fails.append(f"preview-exemptions: {etag}: kind '{ekind}' "
                             f"is already exempt by kind (EXEMPT_KINDS); "
                             f"previewExempt is for visual kinds only")
                continue
            exempt_reasons[(ekind, eid)] = reason

    for n, item in enumerate(items):
        tag = item.get("id", f"<entry {n}>")
        for f in REQUIRED + ["file", "call"]:
            if f not in item:
                fails.append(f"{tag}: missing field '{f}'")
        if item.get("kind") not in KINDS:
            fails.append(f"{tag}: unknown kind '{item.get('kind')}'")
            continue
        if (item.get("kind"), tag) in seen:
            fails.append(f"{tag}: duplicate id within kind '{item.get('kind')}'")
        seen.add((item.get("kind"), tag))
        for f in ("name", "snippet", "captionSafe", "preview", "since", "call"):
            if f in item and (not isinstance(item[f], str) or not item[f].strip()):
                fails.append(f"{tag}: field '{f}' is empty")
        if not isinstance(item.get("optIn"), bool):
            fails.append(f"{tag}: 'optIn' is not a boolean")
        if not all(f in item for f in REQUIRED + ["file", "call"]):
            continue
        if not exists(item, cache):
            fails.append(f"{tag}: id not found in {item['file']} (kind {item['kind']})")
        # --- preview census: convention + rendered / exempt / pending ---
        want = f"library/previews/{item['kind']}-{tag}.jpg"
        if item.get("preview") != want:
            fails.append(f"{tag}: preview '{item.get('preview')}' breaks the "
                         f"<kind>-<id>.jpg convention (want '{want}')")
        prev = SKILL / item.get("preview", "")
        if item["kind"] in EXEMPT_KINDS:
            exempt += 1
        elif (item["kind"], tag) in exempt_reasons:
            # R-A6: per-item previewExempt with a reason (validated above)
            if prev.is_file() and prev.stat().st_size > 0:
                rendered += 1
                exempt_warnings.append(
                    f"{item['kind']}:{tag}: previewExempt is set but a "
                    f"rendered preview exists ({item['preview']}) - the "
                    f"exemption is moot; counted as rendered")
            elif prev.is_file():
                fails.append(f"{tag}: preview file is zero bytes (claimed render): "
                             f"{item['preview']}")
            else:
                exempt_with_reason += 1
                exempt_with_reason_items.append(f"{item['kind']}:{tag}")
        elif prev.is_file():
            if prev.stat().st_size > 0:
                rendered += 1
            else:
                fails.append(f"{tag}: preview file is zero bytes (claimed render): "
                             f"{item['preview']}")
        else:
            pending.append(item["preview"])

        # ================= schema v2 checks (fire when present) ==========
        kind, since = item["kind"], item.get("since", "")
        new_item = since_gte(since, "6.0")
        # --- category enum + phase-in (check 2) ---
        if "category" in item and item["category"] not in CATEGORIES:
            fails.append(f"{tag}: category '{item['category']}' not in the v6 "
                         f"taxonomy (see LIBRARY.md)")
        if new_item and "category" not in item:
            fails.append(f"{tag}: since >= 6.0 items must carry 'category'")
        # --- tags (free-form in v2; vocabulary is Agent 04's Phase 5) ---
        if "tags" in item and (not isinstance(item["tags"], list) or
                               not all(isinstance(t, str) for t in item["tags"])):
            fails.append(f"{tag}: 'tags' must be a list of strings")
        # --- timing object (check 3) ---
        if "timing" in item:
            tm = item["timing"]
            if not isinstance(tm, dict) or tm.get("mode") not in TIMING_MODES:
                fails.append(f"{tag}: timing.mode must be one of "
                             f"{sorted(TIMING_MODES)}")
            else:
                sec = tm.get("seconds")
                if sec is not None and (isinstance(sec, bool) or
                                        not isinstance(sec, (int, float)) or sec <= 0):
                    fails.append(f"{tag}: timing.seconds must be a number > 0 or null")
                if tm.get("loop") is True and tm["mode"] not in ("loop", "track"):
                    fails.append(f"{tag}: timing.loop=true requires mode 'loop' "
                                 f"or 'track' (got '{tm['mode']}')")
        if new_item and "timing" not in item:
            fails.append(f"{tag}: since >= 6.0 items must carry 'timing'")
        # --- params: shape + reality (check 4) ---
        if "params" in item:
            ps = item["params"]
            if not isinstance(ps, list):
                fails.append(f"{tag}: 'params' must be a list")
                ps = []
            names = set()
            hay = None
            for p in ps:
                if not isinstance(p, dict) or not isinstance(p.get("name"), str) \
                        or not p.get("name"):
                    fails.append(f"{tag}: every param needs a non-empty 'name'")
                    continue
                nm = p["name"]
                if nm in names:
                    fails.append(f"{tag}: duplicate param name '{nm}'")
                names.add(nm)
                if p.get("type") not in PARAM_TYPES:
                    fails.append(f"{tag}: param '{nm}' type must be one of "
                                 f"{sorted(PARAM_TYPES)}")
                if "default" not in p:
                    fails.append(f"{tag}: param '{nm}' has no 'default'")
                rng = p.get("range")
                if rng is not None and (not isinstance(rng, list) or len(rng) != 2
                                        or not all(isinstance(x, (int, float))
                                                   and not isinstance(x, bool)
                                                   for x in rng)
                                        or rng[0] > rng[1]):
                    fails.append(f"{tag}: param '{nm}' range must be [min, max] "
                                 f"numbers with min <= max")
                if kind in PARAM_KINDS:
                    if hay is None:
                        hay = param_haystack(item, cache)
                    # dotted names ('opts.dur') name a field of an options
                    # object: the leaf must be declared and the root present
                    probe = nm.rsplit(".", 1)[-1] if "." in nm else nm
                    if not re.search(rf"\b{re.escape(probe)}\b", hay) or \
                            ("." in nm and not re.search(
                                rf"\b{re.escape(nm.split('.')[0])}\b", hay)):
                        fails.append(f"{tag}: param '{nm}' not found in the "
                                     f"item's call string or signature in "
                                     f"{item['file']} (invented parameter)")
        if new_item and kind in PARAM_KINDS and call_has_params(item.get("call", "")) \
                and not item.get("params"):
            fails.append(f"{tag}: since >= 6.0 and the signature has parameters "
                         f"but 'params' is missing/empty")
        # --- capability + rig vocabularies (checks 6, 7) ---
        for field in ("requires", "provides"):
            if field in item:
                if not isinstance(item[field], list):
                    fails.append(f"{tag}: '{field}' must be a list of tokens")
                else:
                    for tok in item[field]:
                        if not cap_token_ok(tok):
                            fails.append(f"{tag}: {field} token '{tok}' not in "
                                         f"the capability vocabulary (LIBRARY.md)")
        if "rigs" in item:
            if not isinstance(item["rigs"], list):
                fails.append(f"{tag}: 'rigs' must be a list of registry tokens")
            else:
                for tok in item["rigs"]:
                    if tok not in RIG_REGISTRY:
                        fails.append(f"{tag}: rig '{tok}' not in the rig registry "
                                     f"(LIBRARY.md)")
        # --- dependency resolution (check 5; cycles after the loop) ---
        for field in ("depends", "composesWith"):
            if field in item:
                if not isinstance(item[field], list):
                    fails.append(f"{tag}: '{field}' must be a list of 'kind:id' refs")
                    continue
                for ref in item[field]:
                    if not isinstance(ref, str) or ref not in refset:
                        fails.append(f"{tag}: {field} ref '{ref}' does not "
                                     f"resolve to a catalog item")
                    elif field == "depends":
                        if ref == f"{kind}:{tag}":
                            fails.append(f"{tag}: item depends on itself")
                        dep_graph.setdefault(f"{kind}:{tag}", []).append(ref)
        # --- root-motion sanity (check 8) ---
        if "rootMotion" in item:
            if item["rootMotion"] not in ROOT_MOTIONS:
                fails.append(f"{tag}: rootMotion must be one of "
                             f"{sorted(ROOT_MOTIONS)}")
            elif kind in NO_EXTERNAL_KINDS and item["rootMotion"] == "external":
                fails.append(f"{tag}: kind '{kind}' is a static bundle and may "
                             f"not claim rootMotion 'external'")
        # --- transition consistency (check 9) ---
        if "transitions" in item:
            tr = item["transitions"]
            if not isinstance(tr, list) or not set(tr) <= TRANSITION_KINDS:
                fails.append(f"{tag}: transitions must be a subset of "
                             f"{sorted(TRANSITION_KINDS)}")
            elif kind == "pose" and "cut" not in tr:
                fails.append(f"{tag}: poses must include 'cut' in transitions")
        # --- test-reference integrity (check 10) ---
        if "tests" in item:
            if not isinstance(item["tests"], list):
                fails.append(f"{tag}: 'tests' must be a list of paths")
            else:
                for tref in item["tests"]:
                    if not isinstance(tref, str) or not (SKILL / tref).exists():
                        fails.append(f"{tag}: tests ref '{tref}' does not exist "
                                     f"in the skill (dangling test reference)")
        # --- deprecation format (check 11) ---
        if item.get("deprecated") is not None:
            dep = item["deprecated"]
            if not isinstance(dep, str) or not re.match(r"^\d+\.\d+", dep):
                fails.append(f"{tag}: deprecated must start with a version "
                             f"('6.0 - use kind:id')")
            else:
                m = re.search(r"use\s+([a-z]+:[^\s]+)", dep)
                if m and m.group(1) not in refset:
                    fails.append(f"{tag}: deprecated names replacement "
                                 f"'{m.group(1)}' which is not in the catalog")
        # --- optInSwitch (companion string form of optIn) ---
        if "optInSwitch" in item and not isinstance(item["optInSwitch"], str):
            fails.append(f"{tag}: 'optInSwitch' must be a string")
        # --- area-doc cross-check (check 14) ---
        doc_name = AREA_DOCS.get(kind)
        if doc_name:
            if doc_name not in area_texts:
                p = SKILL / "library" / doc_name
                area_texts[doc_name] = p.read_text() if p.is_file() else ""
            if tag not in area_texts[doc_name]:
                fails.append(f"{tag}: id not found in its area doc "
                             f"library/{doc_name} (kind {kind})")

    # --- dependency cycles (check 5b) ---
    for cyc in find_cycles(dep_graph):
        fails.append("dependency cycle: " + " -> ".join(cyc))

    # --- strict previews (check 12b) ---
    if strict_previews and pending:
        fails.append(f"--strict-previews: {len(pending)} visual preview(s) "
                     f"still pending")

    # --- metadata single-source gate (check 13 - FAILURES, v7 P2) ---
    # Runs before the FAIL print so its failures are listed with the rest.
    meta_lines, meta_fails = metadata_gate(items, cache)
    fails.extend(meta_fails)

    for f in fails:
        print("FAIL", f)
    if exempt_warnings:
        print(f"PREVIEW-EXEMPT WARNINGS ({len(exempt_warnings)} - warnings only):")
        for w in exempt_warnings:
            print("  warn:", w)
    print("METADATA (single source of truth: library/index.json - "
          "check 13, gated):")
    for line in meta_lines:
        print(line)
    # --- preview census (v1 line, kept) ---
    print(f"PREVIEWS: {rendered} rendered / {exempt} exempt (non-visual: "
          f"sfx, music, tool, doc, recipe, example) / {exempt_with_reason} "
          f"exempt-with-reason (previewExempt, per-item) / {len(pending)} pending")
    if exempt_with_reason_items and verbose:
        for e in exempt_with_reason_items:
            ek, ei = e.split(":", 1)
            print("  exempt-with-reason preview:", e, "-", exempt_reasons[(ek, ei)])
    if pending and verbose:
        for p in pending:
            print("  pending preview:", p)
    # --- previewSheet census (check 12a - FROZEN denominator, v7 P2 Seat 9) ---
    # The sheet denominator is FROZEN in library/preview-manifest.json
    # (definition + convention: docs/PREVIEW-CONVENTION.md). It is NEVER
    # recomputed from timing fields: the pre-freeze line counted items of
    # any kind with timing.mode track|loop (166) while the pending
    # animated kinds summed to 186, and the two sets differ by 60/40
    # items class by class (reconciliation in the manifest). Frozen
    # definition: an item is sheet-owed iff kind in {clip, motion, shot}
    # and it is not previewExempt (exempt_reasons above, which now
    # includes the p2-09 T4 audit's 7 reclassifications). The manifest
    # must agree with the recomputed owed set or the check FAILS - a
    # census that drifts from its manifest is exactly the failure this
    # freeze exists to end.
    sheet_owed = [it for it in items
                  if it["kind"] in ("clip", "motion", "shot")
                  and (it["kind"], it["id"]) not in exempt_reasons]
    with_sheet = [it for it in sheet_owed if it.get("previewSheet")]
    manifest_path = SKILL / "library" / "preview-manifest.json"
    frozen_total = frozen_gen = frozen_blocked = None
    try:
        mdata = json.loads(manifest_path.read_text())
        mden = mdata["denominator"]
        frozen_total = mden["sheetOwedTotal"]
        frozen_gen = mden["generatable"]
        frozen_blocked = mden["blocked"]
        m_owed = [e for e in mdata["items"] if e["sheet"]["owed"]]
        if len(m_owed) != len(sheet_owed) or \
                {f"{e['kind']}:{e['id']}" for e in m_owed} != \
                {f"{it['kind']}:{it['id']}" for it in sheet_owed}:
            raise ValueError("manifest per-item sheet-owed set disagrees "
                             "with the frozen definition recomputed here")
        if frozen_total != len(sheet_owed):
            raise ValueError(f"manifest sheetOwedTotal {frozen_total} != "
                             f"recomputed {len(sheet_owed)}")
    except Exception as e:
        msg = (f"preview-manifest: frozen sheet denominator unavailable "
               f"or inconsistent ({e}) - see docs/PREVIEW-CONVENTION.md")
        print("FAIL", msg)
        fails.append(msg)
    if frozen_total is not None:
        print(f"PREVIEW SHEETS: {len(with_sheet)}/{frozen_total} sheet-owed "
              f"items carry previewSheet (FROZEN denominator - "
              f"library/preview-manifest.json; generatable {frozen_gen}, "
              f"blocked {frozen_blocked})")
    # --- v2 coverage report (check 15 - never a failure) ---
    total = len(items)
    cov = []
    for f in V2_FIELDS:
        c = sum(1 for it in items
                if (it.get(f) is not None if f == "deprecated" else f in it))
        cov.append(f"{f} {c}/{total} ({round(100 * c / total) if total else 0}%)")
    print("COVERAGE (v2 fields - informational): " + " | ".join(cov))
    if fails:
        print(f"LIBRARY FAIL ({len(fails)} problems, {len(items)} items)")
        return 1
    print(f"LIBRARY OK ({len(items)} items)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
