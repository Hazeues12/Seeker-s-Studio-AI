import test from 'node:test'; import assert from 'node:assert/strict';
import { validateRig, partOrder } from '../../engine/rig.js';
import { starterRig, starterShot, backgrounds } from '../../engine/starter.js';
import { evaluate } from '../../engine/timeline.js';
const p = (id, parent=null, z=0) => ({ id, parent, z, shape:{ type:'rect', w:10, h:10, fill:0 }, pivot:{ x:0, y:0 }, rest:{ x:0, y:0, rotation:0 } });

test('duplicate id rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a'), p('a')] }), /a/));
test('unknown parent rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a','ghost')] }), /a/));
test('cycle rejected', () => assert.throws(() => validateRig({ id:'r', parts:[p('a','b'), p('b','a')] }), /cycle/i));
test('bad shape type rejected', () => { const x = p('a'); x.shape.type = 'star'; assert.throws(() => validateRig({ id:'r', parts:[x] }), /a/); });
test('parents before children', () => { const ids = partOrder({ id:'r', parts:[p('hand','arm'), p('arm','torso'), p('torso')] }).map(x => x.id); assert.ok(ids.indexOf('torso') < ids.indexOf('arm') && ids.indexOf('arm') < ids.indexOf('hand')); });
test('siblings ordered by z', () => { const ids = partOrder({ id:'r', parts:[p('root'), p('front','root',2), p('back','root',-1)] }).map(x => x.id); assert.deepEqual(ids, ['root','back','front']); });
test('starter rig is valid and has core parts', () => { validateRig(starterRig); for (const id of ['torso','head','armL_upper','armL_lower','armR_upper','armR_lower','legL','legR']) assert.ok(starterRig.parts.some(x => x.id === id), id); });
test('starter shot evaluates every frame', () => { for (let i = 0; i <= 144; i++) { const s = evaluate(starterShot, i/24); assert.ok(Number.isFinite(s.cast[0].x)); } });
test('starter shot animates head and arms', () => { const a = evaluate(starterShot,0).cast[0].parts, b = evaluate(starterShot,3).cast[0].parts; assert.notEqual(a.head, b.head); assert.notEqual(a.armR_upper, b.armR_upper); });
test('starter background exists', () => assert.ok(backgrounds[starterShot.background]));
import { rootPart, MOUTH_SHAPES, EYE_STATES } from '../../engine/rig.js';
test('rig constants match Rhubarb and eye states', () => { assert.deepEqual(MOUTH_SHAPES, ['X','A','B','C','D','E','F','G','H']); assert.deepEqual(EYE_STATES, ['open','half','closed']); });
test('rootPart returns the part without a parent', () => assert.equal(rootPart(starterRig).id, 'torso'));
test('validateRig accepts image shapes and swap sets', () => {
  const img = { ...p('face'), shape: { type: 'image', w: 20, h: 20, image: new Blob(['x']), imageId: 'img-1' } };
  const rect = { type: 'rect', w: 5, h: 5, fill: 0 };
  validateRig({ id: 'r', parts: [img, p('mouth', 'face')], swaps: [{ id: 'mouth', label: 'Mouth', kind: 'mouth', parts: ['mouth'], options: { X: { mouth: rect }, A: { mouth: rect } } }] });
});
test('validateRig rejects image shapes without a picture or size', () => {
  assert.throws(() => validateRig({ id: 'r', parts: [{ ...p('a'), shape: { type: 'image', w: 20, h: 20 } }] }), /a/);
  assert.throws(() => validateRig({ id: 'r', parts: [{ ...p('a'), shape: { type: 'image', w: 0, h: 20, image: new Blob(['x']), imageId: 'img-1' } }] }), /a/);
});
test('validateRig rejects swaps naming unknown parts or bad mouth names', () => {
  const rect = { type: 'rect', w: 5, h: 5, fill: 0 };
  assert.throws(() => validateRig({ id: 'r', parts: [p('a')], swaps: [{ id: 's', label: 'S', kind: 'custom', parts: ['ghost'], options: { n: { ghost: rect } } }] }), /ghost/);
  assert.throws(() => validateRig({ id: 'r', parts: [p('a')], swaps: [{ id: 'mouth', label: 'M', kind: 'mouth', parts: ['a'], options: { Z: { a: rect } } }] }), /mouth shape/);
  assert.throws(() => validateRig({ id: 'r', parts: [p('a')], swaps: [{ id: 'eyes', label: 'E', kind: 'eyes', parts: ['a'], options: { squint: { a: rect } } }] }), /eye state/);
});
test('picture shapes need a stable imageId (Blobs are copied on every edit, so they cannot be the key)', () => {
  assert.throws(() => validateRig({ id: 'r', parts: [{ ...p('a'), shape: { type: 'image', w: 20, h: 20, image: new Blob(['x']) } }] }), /a/);
  validateRig({ id: 'r', parts: [{ ...p('a'), shape: { type: 'image', w: 20, h: 20, image: new Blob(['x']), imageId: 'img-1' } }] });
});
