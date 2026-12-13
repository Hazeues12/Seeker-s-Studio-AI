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
