// v7.3 regression tests: wardrobe extensions, dry-sad tear suppression,
// AtmosphereRig.hemi + softLightPool, and poster composer compilation/logic.
import * as THREE from 'three';
import { hashOf } from '../face-table/face-fixtures.mjs';

const { validateCharacterDef } = await import('../../template/src/core/characters.ts');
const { lookSignature } = await import('../../template/src/core/cast.ts');
const { applyAtmosphere, ATMOSPHERES, softLightPool } = await import('../../template/src/core/env.ts');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };

// 1. New v7.3 ToonLook wardrobe & facial detail fields alter draw stream cleanly & validate
const patches = [
  { dress: true, dressCol: '#386FA4' },
  { trousers: true },
  { trousers: true, trousersCol: '#243040' },
  { shoeCol: '#4B2E1E' },
  { stubble: true },
  { hairStyle: 'shoulder', hairCol: '#1C1820', hairClipCol: '#E63946' },
  { workJacket: true },
  { workJacket: true, jacketCol: '#1F314A', stripeCol: '#F3D24B', gloveCol: '#5B5146' },
];

for (const patch of patches) {
  const hBase = hashOf({ hairStyle: 'shoulder', hairCol: '#1C1820' }, { mood: 'neutral' });
  const hPatch = hashOf({ hairStyle: 'shoulder', hairCol: '#1C1820', ...patch }, { mood: 'neutral' });
  ok(hBase !== hPatch, `look patch ${JSON.stringify(patch)} modifies painter output`);
  const errs = validateCharacterDef({
    id: 'test_v73', name: 'Test', since: '7.3', capabilities: [], look: patch,
  });
  ok(errs.length === 0, `validateCharacterDef accepts ${JSON.stringify(patch)} (got ${errs.join('; ')})`);
  ok(lookSignature(patch) !== lookSignature({}), `lookSignature distinguishes ${JSON.stringify(patch)}`);
}

// 2. sad default tears vs explicit suppression (tears: 0 / tears: false) vs fractional tears
const hSadDefault = hashOf({}, { mood: 'sad' });
const hSadZero = hashOf({}, { mood: 'sad', tears: 0 });
const hSadFalse = hashOf({}, { mood: 'sad', tears: false });
const hSadFrac = hashOf({}, { mood: 'sad', tears: 0.45 });
ok(hSadZero !== hSadDefault, 'mood:"sad" + tears:0 suppresses forced teardrops');
ok(hSadZero === hSadFalse, 'mood:"sad" tears:0 matches tears:false');
ok(hSadFrac !== hSadDefault && hSadFrac !== hSadZero, 'mood:"sad" + tears:0.45 renders fractional teardrops');

// 3. AtmosphereRig.hemi direct reference update & softLightPool feathered cone helper
const scene = new THREE.Scene();
const key = new THREE.DirectionalLight('#ffffff', 1);
const rim = new THREE.DirectionalLight('#ffffff', 1);
const hemi = new THREE.HemisphereLight('#ffffff', '#000000', 1);
scene.add(key, rim, hemi);
applyAtmosphere(scene, 'night', { rig: { key, rim, hemi } });
ok(Math.abs(hemi.intensity - ATMOSPHERES.night.hemiI) < 1e-6, 'applyAtmosphere syncs rig.hemi intensity directly');
ok(hemi.color.getHexString() === new THREE.Color(ATMOSPHERES.night.hemiSky).getHexString(), 'applyAtmosphere syncs rig.hemi sky color');

const slp = softLightPool({ color: '#FFE0A3', radius: 2.5, height: 4.0, opacity: 0.4, poolOpacity: 0.5 });
ok(slp.group.children.includes(slp.beam) && slp.group.children.includes(slp.pool), 'softLightPool mounts sprite beam and feathered pool disc');
ok(Math.abs(slp.beam.scale.x - 5.0) < 1e-6 && Math.abs(slp.beam.scale.y - 4.0) < 1e-6, 'softLightPool sizes beam to radius*2 x height');
slp.setPower(0.5);
ok(Math.abs(slp.beamMat.opacity - 0.2) < 1e-6 && Math.abs(slp.poolMat.opacity - 0.25) < 1e-6, 'softLightPool.setPower scales beamMat and poolMat opacity smoothly');

console.log(`v73.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
