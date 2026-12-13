import test from 'node:test'; import assert from 'node:assert/strict';
import { validateRig } from '../../engine/rig.js';
import { starterRig } from '../../engine/starter.js';
import { worldPoint, addPart, removePart, updatePart, movePart, movePivot, setParent, setEye, addSwapSet, addSwapOption, setSwapShape, removeSwapSet } from '../../engine/rig-edit.js';

const near = (a, b, msg) => { assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9, `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const part = (rig, id) => rig.parts.find(x => x.id === id);
const box = { type: 'rect', w: 8, h: 8, fill: 0xff0000 };
// a rig with a rotated forearm, so the math is exercised with rotation
const tilted = () => { const r = structuredClone(starterRig); part(r, 'armR_lower').rest.rotation = 30; part(r, 'head').rest.rotation = -12; return r; };

test('edits never mutate the input', () => {
  const before = JSON.stringify(starterRig);
  addPart(starterRig, { parent: 'torso', name: 'Hat', shape: box });
  removePart(starterRig, 'head'); updatePart(starterRig, 'head', { name: 'Face' }); movePart(starterRig, 'head', 1, 1);
  movePivot(starterRig, 'head', 1, 1); setParent(starterRig, 'head', null); setEye(starterRig, 'mouth', true);
  const [withSet, id] = addSwapSet(starterRig, 'custom', { label: 'Face', parts: ['mouth'] });
  addSwapOption(withSet, id, 'angry'); setSwapShape(withSet, id, 'neutral', 'mouth', box); removeSwapSet(withSet, id);
  assert.equal(JSON.stringify(starterRig), before);
});

test('addPart gives a new id, a top-centre pivot and the top z among siblings', () => {
  const [r, id] = addPart(starterRig, { parent: 'head', name: 'Hat', shape: box });
  assert.equal(id, 'part-1');
  const hat = part(r, id);
  assert.deepEqual([hat.parent, hat.name, hat.pivot, hat.rest], ['head', 'Hat', { x: 4, y: 0 }, { x: 0, y: 0, rotation: 0 }]);
  assert.ok(hat.z > Math.max(...starterRig.parts.filter(x => x.parent === 'head').map(x => x.z)));
  assert.equal(addPart(r, { parent: null, name: 'B', shape: box })[1], 'part-2');
  validateRig(r);
});

test('updatePart merges the shape and sets name and z', () => {
  const r = updatePart(starterRig, 'head', { name: 'Face', z: 5, shape: { w: 90 } });
  assert.deepEqual([part(r, 'head').name, part(r, 'head').z, part(r, 'head').shape.w, part(r, 'head').shape.h], ['Face', 5, 90, 74]);
});

test('movePart moves the rest position in parent space', () => {
  const r = movePart(starterRig, 'head', 3, -4);
  assert.deepEqual([part(r, 'head').rest.x, part(r, 'head').rest.y], [3, -100]);
});

test('movePivot keeps the part and its children in place', () => {
  const r0 = tilted();
  const corner = worldPoint(r0, 'armR_lower', 0, 0), hand = worldPoint(r0, 'handR', 3, 3);
  const r1 = movePivot(r0, 'armR_lower', 5, -3);
  assert.deepEqual(part(r1, 'armR_lower').pivot, { x: 13, y: 3 });
  near(worldPoint(r1, 'armR_lower', 0, 0), corner, 'forearm corner');
  near(worldPoint(r1, 'handR', 3, 3), hand, 'hand');
});

test('setParent keeps the on-screen position and refuses cycles', () => {
  const r0 = tilted();
  const before = worldPoint(r0, 'head', 10, 20);
  const r1 = setParent(r0, 'head', 'handR');
  assert.equal(part(r1, 'head').parent, 'handR');
  near(worldPoint(r1, 'head', 10, 20), before, 'head');
  near(worldPoint(setParent(r0, 'head', null), 'head', 10, 20), before, 'head at root');
  assert.throws(() => setParent(r0, 'torso', 'head'), /own child/);
  assert.throws(() => setParent(r0, 'head', 'head'), /own child/);
});

test('removePart re-attaches children in place and cleans eyes and swap sets', () => {
  const r0 = tilted();
  const eye = worldPoint(r0, 'eyeL', 2, 2);
  const r1 = removePart(r0, 'head');
  assert.equal(part(r1, 'eyeL').parent, 'torso');
  near(worldPoint(r1, 'eyeL', 2, 2), eye, 'eye');
  validateRig(r1);
  let [r2] = addSwapSet(r0, 'eyes', { label: 'Eyes', parts: ['eyeL', 'eyeR'] });
  r2 = removePart(r2, 'eyeL');
  assert.deepEqual(r2.eyes, ['eyeR']);
  assert.deepEqual(r2.swaps[0].parts, ['eyeR']);
  assert.ok(Object.values(r2.swaps[0].options).every(o => !('eyeL' in o)));
  validateRig(r2);
  const one = { id: 'o', parts: [structuredClone(starterRig.parts[0])] };
  assert.throws(() => removePart(one, 'torso'), /at least one part/);
});

test('setEye adds and removes blinking parts', () => {
  assert.deepEqual(setEye(starterRig, 'mouth', true).eyes, ['eyeL', 'eyeR', 'mouth']);
  assert.deepEqual(setEye(starterRig, 'eyeL', false).eyes, ['eyeR']);
});

test('addSwapSet seeds options from base shapes; second mouth set throws', () => {
  const [r, id] = addSwapSet(starterRig, 'mouth', { label: 'Mouth', parts: ['mouth'] });
  assert.equal(id, 'mouth');
  assert.deepEqual(Object.keys(r.swaps[0].options), ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  assert.deepEqual(r.swaps[0].options.E.mouth, part(starterRig, 'mouth').shape);
  validateRig(r);
  assert.throws(() => addSwapSet(r, 'mouth', { label: 'Again', parts: ['mouth'] }), /already has mouth shapes/);
  const [r2, eyes] = addSwapSet(r, 'eyes', { label: 'Eyes', parts: ['eyeL', 'eyeR'] });
  assert.deepEqual([eyes, Object.keys(r2.swaps[1].options)], ['eyes', ['open', 'half', 'closed']]);
  assert.throws(() => addSwapSet(r2, 'eyes', { label: 'x', parts: ['eyeL'] }), /already has eye states/);
  const [r3, custom] = addSwapSet(r2, 'custom', { label: 'Face', parts: ['mouth'] });
  assert.deepEqual([custom, Object.keys(r3.swaps[2].options)], ['swap-1', ['neutral']]);
});

test('custom options can be added and edited; duplicate names and non-custom sets refuse', () => {
  let [r, id] = addSwapSet(starterRig, 'custom', { label: 'Face', parts: ['mouth'] });
  r = addSwapOption(r, id, 'angry');
  assert.throws(() => addSwapOption(r, id, 'angry'), /already/);
  r = setSwapShape(r, id, 'angry', 'mouth', box);
  assert.deepEqual(r.swaps[0].options.angry.mouth, box);
  assert.equal(removeSwapSet(r, id).swaps.length, 0);
  const [m] = addSwapSet(starterRig, 'mouth', { label: 'Mouth', parts: ['mouth'] });
  assert.throws(() => addSwapOption(m, 'mouth', 'Z'), /custom/);
});

// ---- review fixes ----
test('deleted part and swap-set ids are never handed out again', () => {
  let [r, a] = addPart(starterRig, { parent: 'head', name: 'Hat', shape: box });
  r = removePart(r, a);
  const [, b] = addPart(r, { parent: 'head', name: 'Sword', shape: box });
  assert.notEqual(b, a);
  let [s, x] = addSwapSet(starterRig, 'custom', { label: 'Face', parts: ['mouth'] });
  s = removeSwapSet(s, x);
  assert.notEqual(addSwapSet(s, 'custom', { label: 'Face', parts: ['mouth'] })[1], x);
});

test('new eye states start half-shut and shut, so the character keeps blinking', () => {
  const [r] = addSwapSet(starterRig, 'eyes', { label: 'Eyes', parts: ['eyeL', 'eyeR'] });
  const h = part(starterRig, 'eyeL').shape.h;
  assert.deepEqual([r.swaps[0].options.open.eyeL.h, r.swaps[0].options.half.eyeL.h, r.swaps[0].options.closed.eyeL.h], [h, h * 0.5, h * 0.1]);
});
