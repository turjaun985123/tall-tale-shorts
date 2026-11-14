// tests/07 — Agent 07 (v6 CLOSE, rig consumption + painter seams).
// Run: cd tests/07 && NODE_PATH="$PWD/nm" bun rig.test.mjs
// (nm/three re-exports the skill's vendored three, per the tests/06 pattern.)
//
// STEP 1 proof obligations, at unit level:
//  (1) DEFAULT_RIG / DEFAULT_RIG_GEOMETRY carry exactly the pre-v6 painter
//      constants they cite (the contract's side of the equality law).
//  (2) The derived identities the painter relies on hold in the rig data
//      (legSpan = thigh + shin, neck = pivot - centre, torso = bot - top,
//      hipY = bodyBot - 26 in the geometry's own terms).
//  (3) toon.ts's STAGE export is built from the rig geometry (same values).
// The pixel-level proof is the golden sheet ledger in findings6/p7-07.md.
import { DEFAULT_RIG, DEFAULT_RIG_GEOMETRY as GEO } from '../../template/src/core/rig.ts';
import { STAGE } from '../../template/src/core/toon.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// (1) proportions == the cited pre-v6 constants
eq(DEFAULT_RIG.proportions.upperArm, 118, 'upperArm = arm() u');
eq(DEFAULT_RIG.proportions.foreArm, 112, 'foreArm = arm() lo');
eq(DEFAULT_RIG.proportions.thigh, 210, 'thigh = standing knee drop');
eq(DEFAULT_RIG.proportions.shin, 216, 'shin = legSpan - thigh');
eq(DEFAULT_RIG.proportions.neck, 140, 'neck = pivot - head centre');
eq(DEFAULT_RIG.proportions.torso, 270, 'torso = bodyBot - bodyTop');

// (1) geometry == the cited pre-v6 constants
eq(GEO.stage.w, 512, 'stage w'); eq(GEO.stage.h, 1024, 'stage h');
eq(GEO.stage.canvasW, 1280, 'canvas W'); eq(GEO.stage.canvasH, 1408, 'canvas H');
eq(GEO.stage.ox, 384, 'stage ox'); eq(GEO.stage.oy, 256, 'stage oy');
eq(GEO.centreX, 256, 'centreX'); eq(GEO.feetY, 1000, 'feetY');
eq(GEO.bodyTop, 330, 'bodyTop'); eq(GEO.bodyBot, 600, 'bodyBot'); eq(GEO.bodyHalfW, 92, 'bodyHalfW');
eq(GEO.hipY, 574, 'hipY'); eq(GEO.headCentreY, 178, 'headCentreY'); eq(GEO.headR, 138, 'headR');
eq(GEO.headPivotY, 318, 'headPivotY'); eq(GEO.kidDrop, 190, 'kidDrop'); eq(GEO.jumpLift, 60, 'jumpLift');
eq(GEO.defaultSitDrop, 220.2, 'defaultSitDrop');
eq(GEO.walkAmp, 0.55, 'walkAmp'); eq(GEO.runAmp, 1.0, 'runAmp');
eq(GEO.walkLift, 34, 'walkLift'); eq(GEO.runLift, 70, 'runLift');
eq(GEO.inkWidth, 9, 'inkWidth'); eq(GEO.legWidth, 15, 'legWidth'); eq(GEO.armWidth, 14, 'armWidth');
eq(GEO.handRx, 15, 'handRx'); eq(GEO.handRy, 17, 'handRy'); eq(GEO.footRx, 20, 'footRx'); eq(GEO.footRy, 10, 'footRy');
eq(GEO.heightDefaultM, 1.75, 'heightDefaultM'); eq(GEO.heightDivisor, 0.96, 'heightDivisor');

// (2) derived identities inside the rig data
eq(GEO.legSpan, GEO.feetY - GEO.hipY, 'legSpan = feetY - hipY');
eq(GEO.legSpan, DEFAULT_RIG.proportions.thigh + DEFAULT_RIG.proportions.shin, 'legSpan = thigh + shin');
eq(DEFAULT_RIG.proportions.neck, GEO.headPivotY - GEO.headCentreY, 'neck prop = pivotY - headCentreY');
eq(DEFAULT_RIG.proportions.torso, GEO.bodyBot - GEO.bodyTop, 'torso prop = bodyBot - bodyTop');
eq(GEO.hipY, GEO.bodyBot - 26, 'hipY = bodyBot - 26 (the painter hip drop)');
const J = {}; for (const j of DEFAULT_RIG.joints) J[j.id] = j;
eq(J.shoulderL.anchor.dx, -66, 'shoulderL anchor dx'); eq(J.shoulderR.anchor.dx, 66, 'shoulderR anchor dx');
eq(J.shoulderL.anchor.dy, 58, 'shoulder anchor dy (rest restatement from pivot)');
eq(J.hipL.anchor.dx, -42, 'hipL anchor dx'); eq(J.hipR.anchor.dx, 42, 'hipR anchor dx');
eq(J.shoulderL.restDeg, 8, 'shoulder rest = painter rest arm[0]');
eq(J.elbowL.restDeg, 6, 'elbow rest = painter rest arm[1]');
eq(J.elbowL.len, DEFAULT_RIG.proportions.upperArm, 'elbow joint len = upperArm (segment ending at elbow)');
eq(J.wristL.len, DEFAULT_RIG.proportions.foreArm, 'wrist joint len = foreArm');
eq(J.kneeL.len, DEFAULT_RIG.proportions.thigh, 'knee joint len = thigh');
eq(J.ankleL.len, DEFAULT_RIG.proportions.shin, 'ankle joint len = shin');
eq(J.head.len, DEFAULT_RIG.proportions.neck, 'head joint len = neck');

// (3) STAGE is the geometry, restated
eq(STAGE.W, GEO.stage.w, 'STAGE.W'); eq(STAGE.H, GEO.stage.h, 'STAGE.H');
eq(STAGE.CW, GEO.stage.canvasW, 'STAGE.CW'); eq(STAGE.CH, GEO.stage.canvasH, 'STAGE.CH');
eq(STAGE.OX, GEO.stage.ox, 'STAGE.OX'); eq(STAGE.OY, GEO.stage.oy, 'STAGE.OY');

console.log(`rig.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
