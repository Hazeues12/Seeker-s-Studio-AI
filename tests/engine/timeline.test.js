import test from 'node:test'; import assert from 'node:assert/strict';
import { ease, evaluate, frameCount, frameTime } from '../../engine/timeline.js';
const key = (t, x, head, e='linear') => ({ t, ease:e, pose:{ x, y:0, scale:1, flip:false, parts:{ head } } });
const anim = keys => ({ duration:4, fps:24, width:1280, height:720, cast:[{ rigId:'r', keys }], camera:[{ t:0, ease:'linear', x:640, y:360, zoom:1 }] });

test('ease endpoints', () => { for (const n of ['linear','easeInOut','snap']) { assert.equal(ease(n,0),0); assert.equal(ease(n,1),1); } });
test('easeInOut is symmetric', () => assert.equal(ease('easeInOut',0.5),0.5));
test('snap holds until 0.7', () => { assert.equal(ease('snap',0.69),0); assert.ok(ease('snap',0.85) > 0.5); });
test('unknown ease throws', () => assert.throws(() => ease('bogus',0.5), /Unknown ease/));
test('linear midpoint', () => { const s = evaluate(anim([key(0,0,0), key(2,100,40)]),1).cast[0]; assert.equal(s.x,50); assert.equal(s.parts.head,20); });
test('holds before first and after last', () => { const a = anim([key(1,10,0), key(2,20,0)]); assert.equal(evaluate(a,0).cast[0].x,10); assert.equal(evaluate(a,4).cast[0].x,20); });
test('t === duration shows last pose', () => assert.equal(evaluate(anim([key(0,0,0), key(4,99,0)]),4).cast[0].x,99));
test('unsorted keys are sorted', () => assert.equal(evaluate(anim([key(2,100,0), key(0,0,0)]),1).cast[0].x,50));
test('single key holds', () => assert.equal(evaluate(anim([key(1,7,0)]),3).cast[0].x,7));
test('missing part counts as 0', () => { const b = key(2,0,0); delete b.pose.parts.head; assert.equal(evaluate(anim([key(0,0,40), b]),1).cast[0].parts.head,20); });
test('rotation does not take shortest path', () => assert.equal(evaluate(anim([key(0,0,0), key(2,0,360)]),1).cast[0].parts.head,180));
test('destination ease is used', () => assert.equal(evaluate(anim([key(0,0,0), key(2,100,0,'snap')]),1).cast[0].x,0));
test('camera interpolates', () => { const a = anim([key(0,0,0)]); a.camera.push({ t:4, ease:'linear', x:640, y:360, zoom:2 }); assert.equal(evaluate(a,2).camera.zoom,1.5); });
test('does not mutate input', () => { const a = anim([key(2,100,0), key(0,0,0)]); const before = JSON.stringify(a); evaluate(a,1); assert.equal(JSON.stringify(a),before); });
test('frames', () => { assert.equal(frameCount({ duration:6, fps:24 }),144); assert.equal(frameTime(12,24),0.5); });
const swapKey = (t, swaps) => ({ t, ease: 'linear', pose: { x: 0, y: 0, scale: 1, flip: false, parts: {}, ...(swaps ? { swaps } : {}) } });
test('evaluate steps swaps and merges them across keys', () => {
  const a = anim([swapKey(1, { mouth: 'A' }), swapKey(2, { eyes: 'half' }), swapKey(3, { mouth: 'E' })]);
  assert.deepEqual(evaluate(a, 0).cast[0].swaps, { mouth: 'A' });
  assert.deepEqual(evaluate(a, 2.5).cast[0].swaps, { mouth: 'A', eyes: 'half' });
  assert.deepEqual(evaluate(a, 3).cast[0].swaps, { mouth: 'E', eyes: 'half' });
  assert.deepEqual(evaluate(anim([key(0, 0, 0)]), 1).cast[0].swaps, {});
});
test('(automatic) on a later key really goes back to automatic from that key on', () => {
  const a = anim([swapKey(0, { mouth: 'E' }), swapKey(1, { mouth: null }), swapKey(2)]);
  assert.deepEqual(evaluate(a, 0.5).cast[0].swaps, { mouth: 'E' });
  assert.deepEqual(evaluate(a, 1).cast[0].swaps, {});
  assert.deepEqual(evaluate(a, 2).cast[0].swaps, {});
});

test('evaluate reports who is talking and the caption', () => {
  const a = { ...anim([key(0, 0, 0)]), captions: true, voice: [{ id: 'voice-1', clipId: 'c', castIndex: 0, start: 1, duration: 1, cues: [{ t: 0, shape: 'D' }], text: 'Hi' }] };
  assert.equal(evaluate(a, 1.5).cast[0].talk, 'D'); assert.equal(evaluate(a, 1.5).caption, 'Hi');
  assert.equal(evaluate(a, 0.5).cast[0].talk, null); assert.equal(evaluate(a, 0.5).caption, null);
});
test('old shots without voice still evaluate', () => {
  const s = evaluate(anim([key(0, 0, 0)]), 1);
  assert.equal(s.cast[0].talk, null); assert.equal(s.caption, null);
});

test('on twos holds each pose for two frames while the camera stays smooth', () => {
  const a = { ...anim([key(0, 0, 0), key(1, 240, 90)]), camera: [{ t: 0, ease: 'linear', x: 0, y: 0, zoom: 1 }, { t: 1, ease: 'linear', x: 240, y: 0, zoom: 1 }], onTwos: true };
  const f1 = evaluate(a, 1 / 24), f2 = evaluate(a, 2 / 24), f3 = evaluate(a, 3 / 24);
  assert.equal(f1.cast[0].x, evaluate(a, 0).cast[0].x);
  assert.notEqual(f2.cast[0].x, f1.cast[0].x);
  assert.equal(f3.cast[0].x, f2.cast[0].x);
  assert.notEqual(f1.camera.x, evaluate(a, 0).camera.x);
  assert.notEqual(evaluate({ ...a, onTwos: false }, 1 / 24).cast[0].x, evaluate(a, 0).cast[0].x);
});
