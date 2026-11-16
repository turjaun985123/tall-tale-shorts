#!/bin/bash
# fetch_talerender.sh — provision the TaleRender binary from the pinned
# GitHub Release asset. CR-B2-04 helper; setup.sh inlines the same logic
# (setup.sh is self-contained) — this file is the standalone, testable
# form of that logic and the one to run by hand for a re-provision.
#
#   bash fetch_talerender.sh [DEST_DIR]
#
# Env pins (the LEAD pins the version at integration; these are the
# defaults this seat verified against the live release on 2026-11-15):
#   TALERENDER_VERSION   release tag to fetch        (default: v1.0.1)
#   TALERENDER_SHA256    expected sha256 of the asset. Default is the
#                        pinned digest for v1.0.1 (below). For any
#                        other version there is NO default: set this
#                        or the download is refused — an unverified
#                        binary is never installed silently.
#   TALERENDER_REPO      default: turjaun985123/talerender
#   TALERENDER_DEST      install dir (arg 1 wins)    (default: ~/talerender-bin)
#
# Behaviour: idempotent — an existing binary that already reports the
# pinned version AND matches the pinned sha256 is left untouched.
# Download goes to a .part file, is hash-verified, chmod +x, then
# renamed into place atomically. A hash mismatch deletes the download
# and fails loudly. Fallback route (CI artifact, needs gh auth) is
# printed on failure — it is NOT attempted automatically, because the
# release asset is the version-pinned route and the CI artifact is
# whatever the chosen run built.
set -u

VERSION="${TALERENDER_VERSION:-v1.0.1}"
REPO="${TALERENDER_REPO:-turjaun985123/talerender}"
DEST="${1:-${TALERENDER_DEST:-$HOME/talerender-bin}}"

# Pinned digests, verified 2026-11-15 via:
#   gh release view v1.0.1 --repo turjaun985123/talerender --json assets
#   (asset "talerender", 19589440 bytes, digest sha256:b331f670…)
# and cross-checked against the provisioned binary on the build VM
# (sha256sum of ~/talerender-bin/talerender = the same digest).
case "$VERSION" in
  v1.0.1) PINNED_SHA="b331f6704ebc8836057aa0e1b0f97421cb638c41ce9757abf0da230846903128" ;;
  *)      PINNED_SHA="" ;;
esac
WANT_SHA="${TALERENDER_SHA256:-$PINNED_SHA}"
URL="https://github.com/${REPO}/releases/download/${VERSION}/talerender"
BIN="$DEST/talerender"

sha_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'; else echo ""; fi; }

# Idempotent fast path: the right bytes are already installed.
if [ -x "$BIN" ] && [ -n "$WANT_SHA" ] && [ "$(sha_of "$BIN")" = "$WANT_SHA" ]; then
  echo "fetch: $BIN already matches $VERSION (sha256 verified) — nothing to do"
  exit 0
fi
if [ -x "$BIN" ] && [ -z "$WANT_SHA" ] && [ "$("$BIN" --version 2>/dev/null | awk '{print $2}')" = "${VERSION#v}" ]; then
  echo "fetch: $BIN already reports version ${VERSION#v} (no pinned sha256 for $VERSION — hash not verified)"
  exit 0
fi

if [ -z "$WANT_SHA" ]; then
  echo "fetch: REFUSING to download $VERSION without a pinned sha256." >&2
  echo "  No digest is pinned in this script for $VERSION. Set TALERENDER_SHA256=<digest>" >&2
  echo "  (read it from: gh release view $VERSION --repo $REPO --json assets)" >&2
  echo "  or pin TALERENDER_VERSION to a release whose digest is pinned here." >&2
  exit 1
fi

mkdir -p "$DEST"
PART="$BIN.part"
echo "fetch: downloading $URL"
if command -v curl >/dev/null 2>&1; then
  curl -fL --retry 2 -o "$PART" "$URL" || { rm -f "$PART"; echo "fetch: download FAILED (curl). Fallback (CI artifact route, needs gh auth):" >&2; echo "  gh run list --repo $REPO --workflow CI --limit 5" >&2; echo "  gh run download <run-id> --repo $REPO -n talerender-binary -D $DEST" >&2; exit 1; }
elif command -v wget >/dev/null 2>&1; then
  wget -O "$PART" "$URL" || { rm -f "$PART"; echo "fetch: download FAILED (wget). See the CI-artifact fallback in this script's header." >&2; exit 1; }
else
  echo "fetch: neither curl nor wget found — install one, or use the gh CI-artifact route:" >&2
  echo "  gh run download <run-id> --repo $REPO -n talerender-binary -D $DEST" >&2
  exit 1
fi

GOT_SHA="$(sha_of "$PART")"
if [ -z "$GOT_SHA" ]; then rm -f "$PART"; echo "fetch: no sha256 tool (sha256sum/shasum) available to verify the download — refusing to install unverified bytes" >&2; exit 1; fi
if [ "$GOT_SHA" != "$WANT_SHA" ]; then
  rm -f "$PART"
  echo "fetch: SHA256 MISMATCH for $VERSION — download deleted, nothing installed." >&2
  echo "  expected: $WANT_SHA" >&2
  echo "  got:      $GOT_SHA" >&2
  echo "  If the release was legitimately re-issued, verify the new digest by hand, then re-pin." >&2
  exit 1
fi
chmod +x "$PART"
mv "$PART" "$BIN"
echo "fetch: installed $BIN ($VERSION, sha256 verified: $GOT_SHA)"
"$BIN" --version 2>/dev/null || true
echo "fetch: point the adapter at it:  export TALERENDER_BIN=$BIN"
