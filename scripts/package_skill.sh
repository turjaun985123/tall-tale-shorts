#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/tall-tale-shorts-skill.zip}"
python3 - "$ROOT" "$OUT" <<'PY'
import hashlib, pathlib, subprocess, sys, zipfile
root = pathlib.Path(sys.argv[1]).resolve()
out = pathlib.Path(sys.argv[2]).resolve()
tracked = subprocess.check_output(["git", "-C", str(root), "ls-files", "-co", "--exclude-standard", "-z"]).decode().split("\0")
excluded = (".git/", "node_modules/", ".venv/", "__pycache__/", "library/previews/", "legacy/",
            "docs/BRANCH-TRIGGER-CHECKLIST.md", "docs/CORPUS-MANIFEST.md", "docs/corpus-manifest.json",
            "docs/STYLE-MEASURED-ADDENDUM-DRAFT.md", "docs/studies/")
files = [p for p in tracked if p and p not in {"ALL_REPO_CODE.txt", "ALL_REPO_CODE_2.txt"} and not p.endswith(".zip") and not any(p.startswith(x) for x in excluded) and not p.endswith((".pyc", ".pyo"))]
out.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for rel in files:
        path = root / rel
        if path.is_file(): z.write(path, rel)
digest = hashlib.sha256(out.read_bytes()).hexdigest()
print(f"PACKAGE FILES: {len(files)}")
print(f"PACKAGE BYTES: {out.stat().st_size}")
print(f"PACKAGE SHA256: {digest}")
print(f"PACKAGE: {out}")
PY
