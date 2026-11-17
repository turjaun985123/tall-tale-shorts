#!/usr/bin/env python3
"""Citation check (Agent 26): every library id cited in
library/storytelling.md — and every id the planner itself emits from
template/tools/story_beats.py — must exist in library/index.json or in
a registration fragment under findings6/reg/. A cited-but-missing id
is a defect; this test is the mechanical proof.

Run: python3 -m unittest tests6.26.test_cited_ids  (or discover -s tests/26)
"""
import json, re, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent.parent
REG_DIR = Path.home() / 'workspace' / 'tall-tale-upgrade' / 'v6-wave' / 'findings6' / 'reg'
KIND_RE = re.compile(
    r'\b(set|atmosphere|pose|mood|held|prop3d|sfx|music|tool|shot|look|'
    r'motion|clip|character|doc|recipe|transition|secondary|rig):'
    r'([A-Za-z0-9_][A-Za-z0-9_-]*)')

def registered_ids():
    ids = set()
    idx = json.loads((SKILL / 'library' / 'index.json').read_text())
    for it in idx['items']:
        ids.add(f"{it['kind']}:{it['id']}")
    for f in sorted(REG_DIR.glob('reg-*.json')):
        data = json.loads(f.read_text())
        for it in (data if isinstance(data, list) else data.get('items', [])):
            if isinstance(it, dict) and 'kind' in it and 'id' in it:
                ids.add(f"{it['kind']}:{it['id']}")
    return ids

def cited(path):
    return {f'{k}:{i}' for k, i in KIND_RE.findall(path.read_text())}

class CitedIds(unittest.TestCase):
    def test_storytelling_md_citations_exist(self):
        valid = registered_ids()
        refs = cited(SKILL / 'library' / 'storytelling.md')
        self.assertGreater(len(refs), 20, 'suspiciously few citations found')
        missing = sorted(refs - valid)
        self.assertEqual(missing, [], f'cited but not registered: {missing}')
        print(f'storytelling.md: {len(refs)} distinct ids cited, all registered')

    def test_planner_emitted_ids_exist(self):
        valid = registered_ids()
        refs = cited(SKILL / 'template' / 'tools' / 'story_beats.py')
        self.assertGreater(len(refs), 10)
        missing = sorted(refs - valid)
        self.assertEqual(missing, [], f'planner cites unregistered ids: {missing}')
        print(f'story_beats.py: {len(refs)} distinct ids cited, all registered')

if __name__ == '__main__':
    unittest.main()
