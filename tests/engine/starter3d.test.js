import test from 'node:test'; import assert from 'node:assert/strict';
import { makeStarterVrm, STARTER_MODEL_ID, STARTER_MODEL_NAME } from '../../engine/starter3d.js';

const BONES = ['hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'];
const EXPRESSIONS = ['aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'happy', 'angry', 'sad', 'surprised'];

function readGlb(buffer) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const binLength = view.getUint32(20 + jsonLength, true);
  return { magic, version: view.getUint32(4, true), total: view.getUint32(8, true), json, binLength };
}

test('the starter is a valid GLB container', () => {
  const buffer = makeStarterVrm();
  const glb = readGlb(buffer);
  assert.equal(glb.magic, 'glTF'); assert.equal(glb.version, 2); assert.equal(glb.total, buffer.byteLength);
  assert.equal(glb.binLength, glb.json.buffers[0].byteLength);
  assert.equal(buffer.byteLength % 4, 0);
});

test('the starter is a VRM 1.0 character with every humanoid bone and expression', () => {
  const { json } = readGlb(makeStarterVrm());
  assert.ok(json.extensionsUsed.includes('VRMC_vrm')); assert.ok(json.extensionsUsed.includes('VRMC_materials_mtoon'));
  const vrm = json.extensions.VRMC_vrm;
  assert.equal(vrm.specVersion, '1.0'); assert.equal(vrm.meta.name, STARTER_MODEL_NAME);
  for (const bone of BONES) assert.ok(json.nodes[vrm.humanoid.humanBones[bone]?.node], bone);
  for (const name of EXPRESSIONS) {
    const binds = vrm.expressions.preset[name]?.morphTargetBinds;
    assert.ok(binds?.length, name);
    for (const bind of binds) assert.ok(json.meshes[json.nodes[bind.node].mesh].primitives.every(p => p.targets.length > bind.index), name);
  }
  assert.equal(STARTER_MODEL_ID, 'starter-3d');
});

test('the starter is about 1.4 m tall and stands on the floor', () => {
  const { json } = readGlb(makeStarterVrm());
  // World y of every node origin, following parents (no rotations in the rest pose).
  const parent = new Map();
  json.nodes.forEach((node, i) => (node.children || []).forEach(c => parent.set(c, i)));
  const worldY = i => { let y = 0; for (let at = i; at !== undefined; at = parent.get(at)) y += json.nodes[at].translation?.[1] ?? 0; return y; };
  const bones = json.extensions.VRMC_vrm.humanoid.humanBones;
  assert.ok(worldY(bones.head.node) > 0.95 && worldY(bones.head.node) < 1.15);
  assert.ok(worldY(bones.leftFoot.node) > 0 && worldY(bones.leftFoot.node) < 0.12);
});

test('the same bytes every time', () => assert.deepEqual(new Uint8Array(makeStarterVrm()), new Uint8Array(makeStarterVrm())));
