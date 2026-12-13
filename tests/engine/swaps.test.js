import test from 'node:test'; import assert from 'node:assert/strict';
import { resolveShapes, usesEyeScale } from '../../engine/swaps.js';
import { starterRig } from '../../engine/starter.js';
import { addSwapSet, setSwapShape } from '../../engine/rig-edit.js';

const box = { type: 'rect', w: 9, h: 9, fill: 0x00ff00 };
const [withEyes] = addSwapSet(starterRig, 'eyes', { label: 'Eyes', parts: ['eyeL', 'eyeR'] });
const [withMouth] = addSwapSet(withEyes, 'mouth', { label: 'Mouth', parts: ['mouth'] });
const pose = (blink, swaps = {}) => ({ blink, swaps, parts: {} });

test('resolveShapes shows base for parts without swaps and the chosen option for swapped parts', () => {
  const shapes = resolveShapes(withMouth, pose(0, { mouth: 'E' }));
  assert.equal(shapes.get('head'), 'base');
  assert.equal(shapes.get('mouth'), 'mouth:E');
  assert.equal(resolveShapes(withMouth, pose(0)).get('mouth'), 'base');
});

test('resolveShapes picks blink states from the eye set', () => {
  assert.equal(resolveShapes(withEyes, pose(0)).get('eyeL'), 'eyes:open');
  assert.equal(resolveShapes(withEyes, pose(0, { eyes: 'half' })).get('eyeR'), 'eyes:half');
  assert.equal(resolveShapes(withEyes, pose(0.3)).get('eyeL'), 'eyes:half');
  assert.equal(resolveShapes(withEyes, pose(0.7)).get('eyeL'), 'eyes:closed');
});

test('without a half state, a strong blink closes and a light one stays open', () => {
  const rig = structuredClone(withEyes); delete rig.swaps[0].options.half;
  assert.equal(resolveShapes(rig, pose(0.3)).get('eyeL'), 'eyes:open');
  assert.equal(resolveShapes(rig, pose(0.5)).get('eyeL'), 'eyes:closed');
});

test('a swap option missing a shape for a part leaves that part on its base shape', () => {
  const rig = structuredClone(withEyes); delete rig.swaps[0].options.closed.eyeR;
  const shapes = resolveShapes(rig, pose(1));
  assert.deepEqual([shapes.get('eyeL'), shapes.get('eyeR')], ['eyes:closed', 'base']);
});

test('an unknown option name falls back to base', () => assert.equal(resolveShapes(withMouth, pose(0, { mouth: 'Q' })).get('mouth'), 'base'));

test('a rig with eye parts but no eye set keeps scale blink; a rig without eyes is a no-op', () => {
  assert.equal(usesEyeScale(starterRig), true);
  assert.equal(usesEyeScale(withEyes), false);
  const noEyes = { ...structuredClone(starterRig), eyes: [] };
  assert.equal(usesEyeScale(noEyes), false);
  assert.ok([...resolveShapes(noEyes, pose(1)).values()].every(v => v === 'base'));
  assert.ok(setSwapShape(withMouth, 'mouth', 'E', 'mouth', box));
});

import { MOUTH_FALLBACK, MOUTH_OPEN, mouthParts } from '../../engine/swaps.js';
const talking = (talk, swaps = {}) => ({ blink: 0, swaps, parts: {}, talk });
const mouthOnly = names => { const rig = structuredClone(withMouth); const set = rig.swaps.find(s => s.kind === 'mouth'); for (const k of Object.keys(set.options)) if (!names.includes(k)) delete set.options[k]; for (const n of names) set.options[n] ??= { mouth: box }; return rig; };

test('a talking mouth shows the lip-sync shape', () => assert.equal(resolveShapes(mouthOnly(['X', 'A', 'D']), talking('D')).get('mouth'), 'mouth:D'));
test('a missing lip-sync shape falls back to a similar one, then to the drawing', () => {
  assert.equal(resolveShapes(mouthOnly(['X', 'B']), talking('C')).get('mouth'), 'mouth:B');
  assert.equal(resolveShapes(mouthOnly(['X']), talking('D')).get('mouth'), 'base');
});
test('a mouth chosen on a key beats lip sync', () => assert.equal(resolveShapes(mouthOnly(['A', 'D']), talking('D', { mouth: 'A' })).get('mouth'), 'mouth:A'));
test('rigs without a mouth set squash their mouth part', () => {
  assert.deepEqual(mouthParts(starterRig), ['mouth']);
  assert.deepEqual(mouthParts(withMouth), []);
  assert.equal(MOUTH_OPEN.X, 1); assert.ok(MOUTH_OPEN.D > MOUTH_OPEN.B);
  assert.deepEqual(MOUTH_FALLBACK.C, ['B']);
});
