import test from 'node:test'; import assert from 'node:assert/strict';
import { BONES, AXES, partKey, boneRotation, POSES, FACES, TALK_TO_VRM } from '../../engine/poses3d.js';
import { MOUTH_SHAPES } from '../../engine/rig.js';

test('17 humanoid bones and three axes', () => {
  assert.equal(BONES.length, 17); assert.ok(BONES.includes('leftUpperArm')); assert.deepEqual(AXES, ['x', 'y', 'z']);
  assert.equal(partKey('head', 'y'), 'head.y');
});
test('bone rotations read from flat parts, missing axes are 0', () => {
  assert.deepEqual(boneRotation({ 'head.y': 20 }, 'head'), { x: 0, y: 20, z: 0 });
  assert.deepEqual(boneRotation({}, 'hips'), { x: 0, y: 0, z: 0 });
});
test('every pose preset names known bones and axes with sane angles', () => {
  for (const name of ['stand', 'walkA', 'walkB', 'run', 'point', 'fight', 'sit']) {
    const pose = POSES[name];
    assert.ok(pose?.label, name);
    for (const [key, value] of Object.entries(pose.parts)) {
      const [bone, axis] = key.split('.');
      assert.ok(BONES.includes(bone) && AXES.includes(axis), name + ' ' + key);
      assert.ok(Math.abs(value) <= 180, name + ' ' + key);
    }
  }
  assert.ok(POSES.stand.parts['leftUpperArm.z'] < -45 && POSES.stand.parts['rightUpperArm.z'] > 45, 'arms rest down');
});
test('faces and lip sync map onto VRM expressions', () => {
  assert.deepEqual(FACES, ['neutral', 'happy', 'angry', 'sad', 'surprised']);
  for (const shape of MOUTH_SHAPES) assert.ok(shape in TALK_TO_VRM, shape);
  assert.equal(TALK_TO_VRM.D, 'aa'); assert.equal(TALK_TO_VRM.X, null);
});
