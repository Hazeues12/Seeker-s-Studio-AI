import test from 'node:test'; import assert from 'node:assert/strict';
import { evaluateFx, blinkAmount, FX_TYPES } from '../../engine/fx.js';
import { evaluate } from '../../engine/timeline.js';
import { starterRig } from '../../engine/starter.js';

const base = (fx = [], extra = {}) => ({ duration: 6, fps: 24, width: 1280, height: 720,
  cast: [{ rigId: 'r', keys: [{ t: 0, ease: 'linear', pose: { x: 0, y: 0, scale: 1, flip: false, parts: {} } }], ...extra }],
  camera: [{ t: 0, ease: 'linear', x: 640, y: 360, zoom: 1 }], fx });
const clip = (type, start, end, params = {}) => ({ id: 'fx-' + type + start, type, start, end, params: { ...FX_TYPES[type].params, ...params } });

test('no fx gives the zero state', () => {
  const s = evaluateFx(base(), 1);
  assert.equal(s.speedLines, null); assert.equal(s.flash, 0); assert.equal(s.eyeGlow, 0); assert.equal(s.bgOffset, 0);
});
test('flash decays from 1 to 0', () => {
  const a = base([clip('impactFlash', 1, 1.3)]);
  assert.equal(evaluateFx(a, 1).flash, 1);
  assert.ok(Math.abs(evaluateFx(a, 1.15).flash - 0.5) < 1e-9);
  assert.equal(evaluateFx(a, 1.3).flash, 0);
});
test('overlapping flashes take the max', () => assert.ok(Math.abs(evaluateFx(base([clip('impactFlash', 1, 2), clip('impactFlash', 1.5, 1.6)]), 1.5).flash - 1) < 1e-9));
test('overlapping scrolls add and hold after the end', () => {
  const a = base([clip('bgScroll', 0, 1, { speed: 100 }), clip('bgScroll', 0.5, 2, { speed: 100 })]);
  assert.ok(Math.abs(evaluateFx(a, 5).bgOffset - (100 * 1 + 100 * 1.5)) < 1e-9);
  assert.ok(Math.abs(evaluateFx(a, 0.25).bgOffset - 25) < 1e-9);
});
test('speed lines ramp in and only exist inside the clip', () => {
  const a = base([clip('speedLines', 1, 2)]);
  assert.ok(Math.abs(evaluateFx(a, 1.05).speedLines.alpha - 0.5) < 1e-9);
  assert.equal(evaluateFx(a, 1.5).speedLines.alpha, 1);
  assert.equal(evaluateFx(a, 0.9).speedLines, null);
  assert.equal(evaluateFx(a, 2).speedLines, null);
});
test('eye glow ramps over 0.2 s', () => {
  const a = base([clip('eyeGlow', 1, 2.5)]);
  assert.ok(Math.abs(evaluateFx(a, 1.1).eyeGlow - 0.5) < 1e-9);
  assert.equal(evaluateFx(a, 1.8).eyeGlow, 1);
});
test('shake moves the camera only inside its range, deterministically', () => {
  const plain = evaluate(base(), 1.1).camera, a = base([clip('shake', 1, 1.4)]);
  assert.deepEqual(evaluate(a, 0.9).camera, evaluate(base(), 0.9).camera);
  assert.notDeepEqual(evaluate(a, 1.1).camera, plain);
  assert.deepEqual(evaluate(a, 1.1).camera, evaluate(a, 1.1).camera);
});
test('evaluate exposes fx state', () => assert.equal(evaluate(base([clip('impactFlash', 1, 1.3)]), 1).fx.flash, 1));
test('blink closes at least once in 6 s and is open most of the time', () => {
  let closed = 0, open = 0, n = 0;
  for (let t = 0; t <= 6; t += 1 / 240) { const b = blinkAmount('seeker', 0, t); n++; if (b >= 0.9) closed++; if (b === 0) open++; }
  assert.ok(closed > 0); assert.ok(open / n >= 0.9);
});
test('evaluate reports blink per member, and blink can be turned off', () => {
  let saw = false; for (let t = 0; t <= 6; t += 1 / 240) if (evaluate(base(), t).cast[0].blink > 0.9) saw = true;
  assert.ok(saw);
  for (let t = 0; t <= 6; t += 1 / 240) assert.equal(evaluate(base([], { blink: false }), t).cast[0].blink, 0);
});
test('starter rig declares its eyes', () => assert.deepEqual(starterRig.eyes, ['eyeL', 'eyeR']));
