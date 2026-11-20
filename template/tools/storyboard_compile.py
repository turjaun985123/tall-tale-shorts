#!/usr/bin/env python3
"""Compile an opt-in storyboard.json into editable src/shots.ts (stdlib only).

Usage: python3 tools/storyboard_compile.py <project> [--force]
Generated files carry hashes. Hand-edited shots.ts is never overwritten unless
--force is explicit.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = Path(__file__).resolve().parent / "storyboard.schema.json"
if not SCHEMA.is_file():
    SCHEMA = ROOT / "library" / "schemas" / "storyboard.schema.json"
PROP_FACTORIES = {"parcel", "platformScale", "chickCrate", "mailSack", "house", "train", "aircraft", "parachute", "windsock", "barn", "tent", "sandbags", "watchtower", "boat", "balloon", "lander", "table", "chair", "shelf", "lantern3D", "bucket", "toolbox"}


class StoryboardError(ValueError):
    pass


def validate_value(value: Any, schema: dict[str, Any], where: str = "$", root_schema: dict[str, Any] | None = None) -> None:
    root_schema = root_schema or schema
    if "$ref" in schema:
        ref = schema["$ref"]
        target: Any = root_schema
        for part in ref.removeprefix("#/").split("/"):
            target = target[part]
        validate_value(value, target, where, root_schema)
        return
    typ = schema.get("type")
    checks = {
        "object": lambda v: isinstance(v, dict),
        "array": lambda v: isinstance(v, list),
        "string": lambda v: isinstance(v, str),
        "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
        "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
        "boolean": lambda v: isinstance(v, bool),
    }
    if typ in checks and not checks[typ](value):
        raise StoryboardError(f"{where}: expected {typ}")
    if "enum" in schema and value not in schema["enum"]:
        raise StoryboardError(f"{where}: {value!r} is not one of {schema['enum']}")
    if typ == "object":
        props = schema.get("properties", {})
        for name in schema.get("required", []):
            if name not in value: raise StoryboardError(f"{where}.{name}: required field is missing")
        if schema.get("additionalProperties") is False:
            extras = set(value) - set(props)
            if extras: raise StoryboardError(f"{where}: unknown field(s): {', '.join(sorted(extras))}")
        for name, item in value.items():
            if name in props: validate_value(item, props[name], f"{where}.{name}", root_schema)
    elif typ == "array":
        if len(value) < schema.get("minItems", 0): raise StoryboardError(f"{where}: needs at least {schema['minItems']} item(s)")
        if "maxItems" in schema and len(value) > schema["maxItems"]: raise StoryboardError(f"{where}: allows at most {schema['maxItems']} item(s)")
        item_schema = schema.get("items", {})
        for i, item in enumerate(value): validate_value(item, item_schema, f"{where}[{i}]", root_schema)
    elif typ == "string":
        if "pattern" in schema and not re.search(schema["pattern"], value): raise StoryboardError(f"{where}: does not match required identifier pattern")
    elif typ == "number" or typ == "integer":
        if "minimum" in schema and value < schema["minimum"]: raise StoryboardError(f"{where}: must be >= {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]: raise StoryboardError(f"{where}: must be <= {schema['maximum']}")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]: raise StoryboardError(f"{where}: must be > {schema['exclusiveMinimum']}")


def validate_cross_refs(data: dict[str, Any], project: Path) -> None:
    cast_ids = [x["id"] for x in data["cast"]]
    set_ids = [x["id"] for x in data["sets"]]
    shot_ids = [x["id"] for x in data["shots"]]
    for label, ids in (("cast", cast_ids), ("set", set_ids), ("shot", shot_ids)):
        if len(ids) != len(set(ids)): raise StoryboardError(f"duplicate {label} id")
    casts, sets = set(cast_ids), set(set_ids)
    props_by_set: dict[str, set[str]] = {}
    for item in data["sets"]:
        props = [p["id"] for p in item.get("props", [])]
        if len(props) != len(set(props)): raise StoryboardError(f"set {item['id']}: duplicate prop id")
        props_by_set[item["id"]] = set(props)
    script_path = project / "script.json"
    line_count = None
    if script_path.exists():
        try: line_count = len(json.loads(script_path.read_text(encoding="utf-8"))["lines"])
        except Exception as exc: raise StoryboardError(f"cannot validate storyboard anchors against script.json: {exc}") from exc
    for shot in data["shots"]:
        if shot["set"] not in sets: raise StoryboardError(f"shot {shot['id']}: unknown set {shot['set']!r}")
        set_def = next(x for x in data["sets"] if x["id"] == shot["set"])
        if shot.get("transitionIn") and shot["transitionIn"]["connectorSet"] not in sets: raise StoryboardError(f"shot {shot['id']}: unknown transition connector set")
        actor_defs = shot["actors"]
        actor_ids = [x["cast"] for x in actor_defs]
        if len(actor_ids) != len(set(actor_ids)): raise StoryboardError(f"shot {shot['id']}: duplicate actor placement")
        for actor in actor_defs:
            if actor["cast"] not in casts: raise StoryboardError(f"shot {shot['id']}: unknown cast id {actor['cast']!r}")
        shown = shot["show"]
        if len(shown) != len(set(shown)): raise StoryboardError(f"shot {shot['id']}: duplicate show entry")
        valid_show = set(actor_ids) | props_by_set[shot["set"]]
        unknown = set(shown) - valid_show
        if unknown: raise StoryboardError(f"shot {shot['id']}: show entries need actor placements or props in its set: {', '.join(sorted(unknown))}")
        missing = set(shown) - set(actor_ids) - props_by_set[shot["set"]]
        if missing: raise StoryboardError(f"shot {shot['id']}: unknown show entries: {', '.join(sorted(missing))}")
        path = shot.get("transitionIn", {}).get("path", [])
        if path and (path[0]["at"] != 0 or path[-1]["at"] != 1 or any(path[i]["at"] >= path[i+1]["at"] for i in range(len(path)-1))):
            raise StoryboardError(f"shot {shot['id']}: transition path must start at 0, end at 1, and increase strictly")
        if line_count is not None:
            if shot["at"]["line"] >= line_count: raise StoryboardError(f"shot {shot['id']}: line anchor is outside script.json")
            for cue in shot.get("cues", []):
                if cue["line"] >= line_count: raise StoryboardError(f"shot {shot['id']}: cue line is outside script.json")


def jslit(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def source_for(data: dict[str, Any]) -> str:
    plan = jslit(data)
    return f'''// Generated by tools/storyboard_compile.py. Edit storyboard.json; do not hand-edit this file.
import * as THREE from 'three';
import {{ Toon, type ToonLook }} from './core/toon';
import {{ LOOK_PRESETS }} from './core/looks';
import {{ POSES }} from './core/poses';
import {{ registerCast, castLook }} from './core/cast';
import {{ registerStageProps, type Shot, type Cue, cut, createShoot, SHOT_CATALOG }} from './core/shots';
export type {{ Shot, Cue }} from './core/shots';
import {{ camera, type Engine }} from './core/engine';
import {{ smootherstep }} from './core/motion';
import * as WD from './core/world';
import * as PR from './core/props';
import {{ applyAtmosphere }} from './core/env';
import {{ Wd }} from './core/timing';

const PLAN: any = {plan};
const V3 = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]);
type SetRecord = {{ scene: THREE.Scene; sun: any; props: Record<string, THREE.Object3D> }};

export function buildShots(E: Engine): {{ shots: Shot[]; cues: Cue[] }} {{
  const sets: Record<string, SetRecord> = {{}};
  const castDefs: Record<string, any> = {{}};
  for (const c of PLAN.cast) {{
    castDefs[c.id] = c;
    registerCast(c.id, {{ ...LOOK_PRESETS[c.preset].look, ...(c.look || {{}}) }} as ToonLook);
  }}
  for (const s of PLAN.sets) {{
    let raw: any;
    if (s.type === 'meadow') raw = WD.meadow(E, s.options || {{}});
    else if (s.type === 'mainStreet') raw = WD.mainStreet(E, s.options || {{}});
    else raw = WD.interior(E, s.options || {{}});
    if (s.atmosphere) applyAtmosphere(raw.scene, s.atmosphere, {{ rig: raw.sun }});
    const props: Record<string, THREE.Object3D> = {{}};
    const staged: THREE.Object3D[] = [];
    for (const p of s.props || []) {{
      const factory = (PR as any)[p.factory] as (...args: any[]) => THREE.Object3D;
      if (typeof factory !== 'function') throw new Error(`Unknown storyboard prop factory ${{p.factory}}`);
      const object = factory(...(p.args || []));
      object.position.set(p.position[0], p.position[1], p.position[2]);
      if (p.rotationY !== undefined) object.rotation.y = p.rotationY;
      raw.scene.add(object); props[p.id] = object; staged.push(object);
    }}
    registerStageProps(raw.scene, staged);
    sets[s.id] = {{ scene: raw.scene, sun: raw.sun, props }};
  }}
  const actors: Record<string, Record<string, Toon>> = {{}};
  for (const s of PLAN.sets) {{
    actors[s.id] = {{}};
    for (const c of PLAN.cast) {{
      const preset = LOOK_PRESETS[c.preset];
      const toon = new Toon(castLook(c.id), {{ ...(preset.height ? {{ height: preset.height }} : {{}}), envMatch: true }});
      sets[s.id].scene.add(toon.group); actors[s.id][c.id] = toon;
    }}
  }}
  const cam = camera(36), shoot = createShoot(E, cam);
  const shots: Shot[] = [], cues: Cue[] = [];
  for (const s of PLAN.shots) {{
    const set = sets[s.set];
    const people = s.actors.map((a: any) => actors[s.set][a.cast]);
    const at = s.at.word ? Wd(s.at.word, s.at.line) : cut(s.at.line);
    for (const cue of s.cues || []) cues.push({{ t: Wd(cue.word, cue.line), type: cue.type, ...(cue.gain !== undefined ? {{ gain: cue.gain }} : {{}}), ...(cue.dur !== undefined ? {{ dur: cue.dur }} : {{}}) }});
    const activeShow = s.show.map((id: string) => actors[s.set][id]?.group || set.props[id]);
    const shot: Shot = {{
      id: s.id, at, note: s.note,
      active: {{ scene: set.scene, show: activeShow }},
      draw(lt, d, t, blit) {{
        for (const actor of s.actors) {{
          const toon = actors[s.set][actor.cast];
          toon.at(actor.position[0], actor.position[1], actor.position[2]);
          if (actor.groundY !== undefined) toon.groundY = actor.groundY;
          toon.set({{ ...(actor.pose ? (POSES as any)[actor.pose] : {{}}), ...(actor.mood ? {{ mood: actor.mood }} : {{}}), ...(actor.legs ? {{ legs: actor.legs }} : {{}}), ...(actor.phase !== undefined ? {{ phase: actor.phase }} : {{}}), ...(actor.lean !== undefined ? {{ lean: actor.lean }} : {{}}) }} as any);
        }}
        const catalog = SHOT_CATALOG.find((x) => x.name === s.camera.helper);
        if (!catalog) throw new Error(`Unknown SHOT_CATALOG helper ${{s.camera.helper}}`);
        const look = {{ fov: s.camera.fov || catalog.fov[0] }};
        shoot(set.scene, people, V3(s.camera.from), V3(s.camera.to), V3(s.camera.look), s.camera.lookTo ? V3(s.camera.lookTo) : null, smootherstep(Math.max(0, Math.min(1, lt / Math.max(d, 0.001)))), look);
        blit();
      }},
    }};
    if (s.transitionIn) {{
      const connector = sets[s.transitionIn.connectorSet];
      const routeCam = camera(36);
      shot.transitionIn = {{ duration: s.transitionIn.duration, path: s.transitionIn.path, draw(pose, _progress, _lt, _d, _t, blit) {{
        routeCam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        routeCam.fov = pose.fov || 36; routeCam.updateProjectionMatrix();
        routeCam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
        people.forEach((toon: Toon) => toon.face(routeCam));
        E.render(connector.scene, routeCam, {{ focus: pose.focus }}); blit();
      }} }};
    }}
    shots.push(shot);
  }}
  return {{ shots, cues }};
}}
'''


def compile_project(project: Path, force: bool = False) -> Path:
    project = project.resolve()
    source_path = project / "storyboard.json"
    output_path = project / "src" / "shots.ts"
    if not source_path.is_file(): raise StoryboardError(f"storyboard not found: {source_path}")
    try: data = json.loads(source_path.read_text(encoding="utf-8"))
    except Exception as exc: raise StoryboardError(f"invalid storyboard JSON: {exc}") from exc
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    validate_value(data, schema, "$", schema)
    validate_cross_refs(data, project)
    body = source_for(data)
    body_hash = hashlib.sha256(body.encode("utf-8")).hexdigest()
    output = f"// STORYBOARD_BODY_SHA256: {body_hash}\n{body}"
    if output_path.exists():
        old = output_path.read_text(encoding="utf-8")
        marker = re.search(r"^// STORYBOARD_BODY_SHA256: ([0-9a-f]{64})\n", old)
        if not force:
            if not marker: raise StoryboardError(f"refusing to overwrite hand-edited {output_path}; pass --force explicitly")
            old_body = old[marker.end():]
            actual = hashlib.sha256(old_body.encode("utf-8")).hexdigest()
            if actual != marker.group(1): raise StoryboardError(f"{output_path} changed after generation; review it or pass --force")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(output, encoding="utf-8")
    return output_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--force", action="store_true", help="allow replacing manually edited src/shots.ts")
    args = parser.parse_args(argv)
    try:
        path = compile_project(args.project, args.force)
    except (OSError, StoryboardError, KeyError, TypeError) as exc:
        print(f"storyboard_compile: ERROR: {exc}", file=sys.stderr)
        return 1
    print(f"storyboard_compile: {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
