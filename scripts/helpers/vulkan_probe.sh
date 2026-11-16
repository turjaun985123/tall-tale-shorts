#!/bin/bash
# vulkan_probe.sh — probe (never assume) that this machine can render
# with TaleRender: a Vulkan ICD exists AND the binary itself can get
# an adapter and produce a frame. CR-B2-04 helper; setup.sh inlines
# the same logic (setup.sh is self-contained).
#
#   bash vulkan_probe.sh [TALERENDER_BIN]
#
# The probe is layered, cheapest first, and the BINARY SMOKE is the
# authoritative layer — ICD files can exist while the loader still
# finds no adapter, and vulkaninfo can be absent on a machine that
# renders fine:
#   1. ICD inventory: JSON manifests under the standard loader dirs
#      (+ $VK_ICD_FILENAMES / $VK_DRIVER_FILES), classified
#      RADV / ANV / NVIDIA / lavapipe / other from the filename.
#   2. vulkaninfo --summary, when the tool exists (vulkan-tools).
#   3. Binary smoke: render ONE scene-file frame to a temp PNG and
#      classify the outcome from POSITIVE evidence:
#        adapter line naming a hardware driver  -> HARDWARE
#        adapter line naming lavapipe/llvmpipe  -> SOFTWARE (works,
#          correctness-only; no speed claim — contract §0)
#        stderr "no wgpu adapter found"         -> NO-ADAPTER (its
#          own verdict, NOT lumped in with other failures)
#        any other non-zero / bad PNG / timeout -> OTHER-FAILURE
#
# Exit codes: 0 = an adapter rendered (hardware or software)
#             3 = NO-ADAPTER (no usable Vulkan driver)
#             1 = OTHER-FAILURE (adapter state unknown/broken)
# Output: one "vulkan: ..." summary line plus evidence lines.
# Target honesty: the production target is the user's Linux PC
# (Ryzen 5 PRO 5650G, Vega 7 iGPU, RADV). No CUDA is involved or
# assumed anywhere in this pipeline.
set -u

BIN="${1:-${TALERENDER_BIN:-}}"
if [ -z "$BIN" ]; then
  for c in "$HOME/talerender-bin/talerender" "$HOME/workspace/talerender/talerender"; do
    [ -x "$c" ] && BIN="$c" && break
  done
fi
if [ -z "$BIN" ] && command -v talerender >/dev/null 2>&1; then BIN="$(command -v talerender)"; fi
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then
  echo "vulkan: UNKNOWN — no talerender binary to smoke with (set TALERENDER_BIN); ICD state alone is not a verdict"
  exit 1
fi

# --- layer 1: ICD inventory -------------------------------------------
ICDS=""
for d in /usr/share/vulkan/icd.d /etc/vulkan/icd.d "$HOME/.local/share/vulkan/icd.d"; do
  [ -d "$d" ] && ICDS="$ICDS $(ls "$d"/*.json 2>/dev/null)"
done
[ -n "${VK_ICD_FILENAMES:-}" ] && ICDS="$ICDS $(echo "$VK_ICD_FILENAMES" | tr ':' ' ')"
[ -n "${VK_DRIVER_FILES:-}" ] && ICDS="$ICDS $(echo "$VK_DRIVER_FILES" | tr ':' ' ')"
ICD_KIND="none found"
for f in $ICDS; do
  case "$(basename "$f")" in
    *radeon*|*radv*) ICD_KIND="RADV (hardware, AMD)" ;;
    *intel*|*anv*)   [ "$ICD_KIND" = "none found" ] && ICD_KIND="ANV (hardware, Intel)" ;;
    *nvidia*)        [ "$ICD_KIND" = "none found" ] && ICD_KIND="NVIDIA (hardware)" ;;
    *lvp*|*lavapipe*) [ "$ICD_KIND" = "none found" ] && ICD_KIND="lavapipe (software)" ;;
    *)               [ "$ICD_KIND" = "none found" ] && ICD_KIND="other ($f)" ;;
  esac
done
echo "vulkan: ICD manifests: ${ICDS:-<none in the standard loader dirs>} -> $ICD_KIND"

# --- layer 2: vulkaninfo (advisory only) ------------------------------
if command -v vulkaninfo >/dev/null 2>&1; then
  vulkaninfo --summary 2>/dev/null | grep -iE "deviceName|driverName|apiVersion" | head -n 6 | sed 's/^/vulkan: vulkaninfo: /'
else
  echo "vulkan: vulkaninfo not installed (package: vulkan-tools) — advisory layer skipped; the binary smoke below is authoritative"
fi

# --- layer 3: binary smoke (authoritative) ----------------------------
SCENE=""
for c in "${TALERENDER_SCENE:-}" "$HOME/workspace/talerender/scenes/ab1.scene.json"; do
  [ -n "$c" ] && [ -f "$c" ] && SCENE="$c" && break
done
if [ -z "$SCENE" ]; then
  echo "vulkan: UNKNOWN — smoke scene fixture not found (set TALERENDER_SCENE to a scene-format JSON, e.g. the repo's scenes/ab1.scene.json); cannot distinguish adapter states without it"
  exit 1
fi
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
OUT="$TMP/smoke.png"; LOG="$TMP/smoke.log"
if command -v timeout >/dev/null 2>&1; then
  timeout "${VULKAN_PROBE_TIMEOUT:-180}" "$BIN" --scene-file "$SCENE" --out "$OUT" >"$LOG" 2>&1; RC=$?
else
  "$BIN" --scene-file "$SCENE" --out "$OUT" >"$LOG" 2>&1; RC=$?
fi
ADAPTER_LINE="$(grep -iE "^(adapter|renderer):" "$LOG" | head -n 1)"
[ -n "$ADAPTER_LINE" ] && echo "vulkan: smoke adapter line: $ADAPTER_LINE"

if [ $RC -eq 124 ]; then
  echo "vulkan: OTHER-FAILURE — smoke timed out after ${VULKAN_PROBE_TIMEOUT:-180}s (log tail: $(tail -n 2 "$LOG" | tr '\n' ' '))"
  exit 1
fi
if grep -qi "no wgpu adapter found" "$LOG"; then
  echo "vulkan: NO-ADAPTER — the binary found no usable Vulkan adapter. This is a driver state, not a binary failure."
  echo "  Remedy (Ubuntu/Debian): sudo apt install mesa-vulkan-drivers vulkan-tools"
  echo "  On the target PC the RADV driver ships in mesa-vulkan-drivers; then re-run and confirm the adapter line names RADV."
  exit 3
fi
if [ $RC -ne 0 ]; then
  echo "vulkan: OTHER-FAILURE — smoke exited $RC without the no-adapter signature (log tail: $(tail -n 3 "$LOG" | tr '\n' ' '))"
  exit 1
fi
# Exit 0: the frame must be a real PNG before any adapter claim.
if [ ! -f "$OUT" ] || [ "$(head -c 4 "$OUT" 2>/dev/null | od -An -tx1 | tr -d ' \n')" != "89504e47" ]; then
  echo "vulkan: OTHER-FAILURE — smoke exited 0 but $OUT is missing or not a PNG"
  exit 1
fi
case "$ADAPTER_LINE" in
  *[Ll]avapipe*|*llvmpipe*|*[Ss]oftware*|*LVP*)
    echo "vulkan: SOFTWARE — renders via lavapipe/llvmpipe (CPU). Correctness is proven; speed is not — production renders belong on RADV hardware."
    exit 0 ;;
  "")
    echo "vulkan: OK — smoke produced a valid PNG but printed no adapter line; adapter identity UNVERIFIED (treat speed as unproven)"
    exit 0 ;;
  *)
    echo "vulkan: HARDWARE — smoke rendered on: $ADAPTER_LINE"
    exit 0 ;;
esac
