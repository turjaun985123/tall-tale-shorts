import assert from 'node:assert/strict';
import { distForHeight, framingHint } from '../../template/tools/framing_math.mjs';

assert.equal(distForHeight(9.2, 0.11, 0.35), 2.8914285714285715);
const small = framingHint({ kind: 'small', heightFraction: 0.11, distance: 9.2, fov: 36 });
assert.match(small, /11%/);
assert.match(small, /2.9 m/);
const overflow = framingHint({ kind: 'exceeds', heightFraction: 1.2, widthFraction: 1.1, distance: 2.1, fov: 36 });
assert.match(overflow, /back camera to about 2.8 m/);
assert.match(framingHint({ kind: 'zone' }), /raise camera aim/);
console.log('P1 FRAMING MATH: PASS');
