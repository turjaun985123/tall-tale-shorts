# PAINTER RULES — standing rules for world painters and the future ink pass

Two standing rules, adopted in v7 Phase 0 as rules on file. Neither rule
ships engine code in Phase 0: Rule 1's execution lands with the world-ink
pass (P5 / v7.1, first item), and Rule 2 binds every painter written from
Phase 0 onward so Phase 4 painters are born compliant. Sources:
ROADMAP-V7 §4.3 and §7.1 R3; findings b4-31 R3, b3-27 L2g/L7, b2-17 S5,
b1-03 P5.

---

## Rule 1 — NOINK default: an unclassified builder is NOINK

### The rule

> **No world-ink pass may draw around a 2D thing.** Every scene builder
> is classified **INK** (its geometry edges may be inked by a future
> world-ink pass) or **NOINK** (excluded from the world-only ink
> re-render). Classification is **derived from the builder registry, not
> hand-maintained**: every builder carries its INK/NOINK classification
> as part of its registration, and **any builder with no classification
> defaults to NOINK** — the fallback fails safe (un-inked), never to
> outlined. The following are **explicitly NOINK**, without exception:
> character and effect cards; `attach3D` / held props (a prop in a
> character's hand is part of the character's read — inking it welds
> character to world); character blob/cast shadows; text plates and
> painted signs (2D lettering living in the 3D world — ink would outline
> glyphs); the sky dome; clouds; smoke; sprites; and water with vertex
> displacement.

### Derivation mechanism

- The NOINK list is **generated** from the builder registry: the same
  registration that makes a builder exist in the scene/world system
  (the builders in `template/src/core/world.ts`, `world2.ts` and
  `env.ts`, and any registry they register into) must carry the
  builder's INK/NOINK classification.
- A generator enumerates the registry and emits the published NOINK
  list (every builder whose classification is NOINK, plus every builder
  with no classification, by the fallback above). A hand-edited list is
  not a source of truth: if the generated list and any written list
  disagree, the generated list wins and the written one is regenerated.
- Adding a builder without a classification therefore adds it to the
  NOINK list automatically. Classifying a builder INK is a deliberate,
  reviewable act at registration time — never a default.

### Enforcement point

- **At registration (primary):** the fallback above — unclassified ⇒
  NOINK — is applied where builders register, so a later-added builder
  defaults to safe, not to outlined. (Mirrors the ink pass's per-frame
  fallback traversal: unknown geometry is excluded, not inked.)
- **At ink-pass acceptance (P5 / v7.1, when the pass is built):** a
  NOINK audit scene exercising **every** builder class — including a
  held prop and a text plate, not only cards/sky/effects — must show
  **zero** rectangle outlines around any card, sky element, effect,
  held prop or glyph. A builder class that cannot be audited ships
  ink-OFF until it can; a missed exclusion is a charter defect, not a
  visual bug.
- **Hierarchy acceptance (same gate):** on near/mid/far stills, the
  protagonist's outline weight and darkness at their depth must meet or
  exceed world ink at the same depth. World ink must never out-ink the
  cast; if the width law fails this at distance, the law's far value or
  the ink colour is recalibrated before ink ships.
- **Until the ink pass exists (Phase 0 → P5):** this rule is in force
  as documentation — the registry-derived list is published, the
  composer slot for ink stays reserved, and no painter or builder may
  be written in a way that presumes it will be inked (see Rule 2).

---

## Rule 2 — The painted-line rule (painter doc rule)

### The rule

> **Paint texture seams, grout and frames as dark tints of the local
> colour — never on a geometry edge a future ink pass owns.** A painted
> line that sits on an edge the ink pass will also draw produces a
> double line. Painted lines belong to surfaces (the seam *in* a wall,
> the grout *between* stones, the frame *on* a panel); silhouette and
> geometry edges belong to ink, present or future.

### Scope and compliance

- Applies to **every world texture painter** — the painters in
  `template/src/core/world.ts`, `world2.ts` and `env.ts`, and every new
  painter added from Phase 0 onward (in particular the Phase 4
  stone-course and roof-tile painters, which are born under this rule).
- A painter complies when: (a) every line it paints is a tint (a darker
  shade of the surface's own local colour), not a near-black outline
  colour; and (b) no painted line coincides with a geometry edge —
  silhouette, corner or crease — that the ink pass owns under Rule 1's
  INK classification.
- Cost of compliance now is zero (it constrains where paint goes, not
  how much); cost of retrofit after the ink pass lands is a repaint of
  every offending texture. That asymmetry is why the rule is adopted
  before any ink exists.
