import test from 'node:test'; import assert from 'node:assert/strict';
import { snapTime, keyIndexAt, setPartRotation, setPosition, setKeyEase, deleteKey, applyCameraPreset, addFx, removeFx } from '../../engine/edit.js';

const key = (t, head, x = 0) => ({ t, ease: 'linear', pose: { x, y: 0, scale: 1, flip: false, parts: { head } } });
const anim = () => ({ id: 's', duration: 4, fps: 24, width: 1280, height: 720, fx: [],
  cast: [{ rigId: 'r', keys: [key(0, 0), key(2, 40)] }], camera: [{ t: 0, ease: 'linear', x: 640, y: 360, zoom: 1 }] });

test('snaps to frames', () => assert.equal(snapTime(anim(), 1.013), 1));
test('keyIndexAt finds keys within half a frame', () => {
  const keys = anim().cast[0].keys;
  assert.equal(keyIndexAt(keys, 2.01, 24), 1); assert.equal(keyIndexAt(keys, 1, 24), -1);
});
test('inserts a key holding the evaluated in-between pose', () => {
  const next = setPartRotation(anim(), 0, 'armR_upper', 90, 1);
  const k = next.cast[0].keys.find(k => k.t === 1);
  assert.equal(k.pose.parts.head, 20); assert.equal(k.pose.parts.armR_upper, 90); assert.equal(k.ease, 'easeInOut');
  assert.equal(k.pose.blink, undefined); assert.equal(k.pose.rigId, undefined);
});
test('edits an existing key within half a frame', () => {
  const next = setPartRotation(anim(), 0, 'head', 5, 2.01);
  assert.equal(next.cast[0].keys.length, 2); assert.equal(next.cast[0].keys[1].pose.parts.head, 5);
});
test('does not mutate the input', () => {
  const a = anim(), before = JSON.stringify(a);
  setPartRotation(a, 0, 'head', 5, 1); setPosition(a, 0, 9, 9, 3); setKeyEase(a, { cast: 0 }, 0, 'snap');
  deleteKey(a, { cast: 0 }, 0); applyCameraPreset(a, 'pushIn'); removeFx(addFx(a, 'shake', 1), 'fx-1');
  assert.equal(JSON.stringify(a), before);
});
test('keys stay sorted', () => assert.deepEqual(setPosition(anim(), 0, 5, 5, 1).cast[0].keys.map(k => k.t), [0, 1, 2]));
test('setPosition sets x and y at the playhead', () => {
  const k = setPosition(anim(), 0, 100, 50, 3).cast[0].keys.find(k => k.t === 3);
  assert.deepEqual([k.pose.x, k.pose.y], [100, 50]);
});
test('setKeyEase changes only that key, for cast and camera tracks', () => {
  const a = setKeyEase(anim(), { cast: 0 }, 1, 'snap');
  assert.deepEqual(a.cast[0].keys.map(k => k.ease), ['linear', 'snap']);
  assert.equal(setKeyEase(anim(), 'camera', 0, 'snap').camera[0].ease, 'snap');
});
test('deleteKey removes a key but never the last one', () => {
  assert.equal(deleteKey(anim(), { cast: 0 }, 0).cast[0].keys.length, 1);
  const a = anim(); assert.equal(deleteKey(a, 'camera', 0), a);
});
test('camera presets', () => {
  const c = { x: 640, y: 360 };
  assert.deepEqual(applyCameraPreset(anim(), 'hold').camera, [{ t: 0, ease: 'linear', ...c, zoom: 1 }]);
  assert.deepEqual(applyCameraPreset(anim(), 'pushIn').camera, [{ t: 0, ease: 'linear', ...c, zoom: 1 }, { t: 4, ease: 'easeInOut', ...c, zoom: 1.25 }]);
  assert.deepEqual(applyCameraPreset(anim(), 'pullBack').camera.map(k => k.zoom), [1.25, 1]);
  assert.deepEqual(applyCameraPreset(anim(), 'panLeft').camera.map(k => [k.x, k.zoom]), [[800, 1.15], [480, 1.15]]);
  assert.deepEqual(applyCameraPreset(anim(), 'panRight').camera.map(k => [k.x, k.zoom]), [[480, 1.15], [800, 1.15]]);
  assert.throws(() => applyCameraPreset(anim(), 'spin'), /Unknown camera preset/);
});
test('addFx uses default lengths, clamps to the shot, spans the shot for bgScroll, numbers ids', () => {
  let a = addFx(anim(), 'impactFlash', 1.013);
  assert.deepEqual([a.fx[0].id, a.fx[0].start, a.fx[0].end], ['fx-1', 1, 1.3]);
  assert.equal(a.fx[0].params.color, 0xffffff);
  a = addFx(a, 'eyeGlow', 3.5); assert.deepEqual([a.fx[1].id, a.fx[1].end], ['fx-2', 4]);
  a = addFx(a, 'bgScroll', 2); assert.deepEqual([a.fx[2].start, a.fx[2].end], [0, 4]);
  assert.throws(() => addFx(anim(), 'lasers', 1), /Unknown effect/);
});
test('removeFx removes by id', () => assert.equal(removeFx(addFx(anim(), 'shake', 1), 'fx-1').fx.length, 0));
test('addFx near the end of the shot moves the clip back so it keeps its full length', () => {
  const a = addFx(anim(), 'impactFlash', 4);
  assert.deepEqual([a.fx[0].start, a.fx[0].end], [3.7, 4]);
});
import { addCastMember, removeCastMember, setSwap } from '../../engine/edit.js';
test('addCastMember adds one key at the snapped time and spreads characters across the stage', () => {
  let a = addCastMember(anim(), 'rin', 1.013);
  assert.equal(a.cast.length, 2);
  assert.deepEqual(a.cast[1], { rigId: 'rin', keys: [{ t: 1, ease: 'linear', pose: { x: 896, y: 540, scale: 1.4, flip: false, parts: {} } }] });
  a = addCastMember(a, 'kai', 0);
  assert.equal(a.cast[2].keys[0].pose.x, 384);
});
test('removeCastMember removes a member but keeps the last one', () => {
  const a = addCastMember(anim(), 'rin', 0);
  assert.deepEqual(dropCast(a, 0).cast.map(m => m.rigId), ['rin']);
  const one = anim();
  assert.equal(removeCastMember(one, 0), one);
});
test('setSwap auto-keys at the playhead and null removes the swap', () => {
  const a = setSwap(anim(), 0, 'mouth', 'E', 1);
  const key = a.cast[0].keys.find(k => k.t === 1);
  assert.deepEqual(key.pose.swaps, { mouth: 'E' });
  assert.deepEqual(setSwap(a, 0, 'mouth', null, 1).cast[0].keys.find(k => k.t === 1).pose.swaps, { mouth: null });
});

import { addVoiceLine, moveVoiceLine, setVoiceText, removeVoiceLine, setCaptions, removeCastMember as dropCast, setPartRotation as rotate } from '../../engine/edit.js';
const cue = [{ t: 0, shape: 'D' }];
const voiced = () => {
  const a = anim(); a.cast.push({ rigId: 'r2', keys: [key(0, 0)] }, { rigId: 'r3', keys: [key(0, 0)] });
  return a;
};
const addLine = (a, castIndex, start = 1) => addVoiceLine(a, { clipId: 'c' + castIndex, castIndex, start, duration: 1, cues: cue });

test('voice lines get fresh ids that are never reused', () => {
  let [a, id1] = addLine(anim(), 0); let id2; [a, id2] = addLine(a, 0, 2);
  assert.deepEqual([id1, id2], ['voice-1', 'voice-2']);
  a = removeVoiceLine(a, id2); const [, id3] = addLine(a, 0);
  assert.equal(id3, 'voice-3');
  assert.equal(a.voice.length, 1); assert.equal(a.voice[0].text, '');
});
test('voice line starts are snapped and kept inside the shot', () => {
  const [a, id] = addLine(anim(), 0, 99);
  assert.ok(Math.abs(a.voice[0].start - (4 - 1 / 24)) < 1e-9);
  assert.equal(moveVoiceLine(a, id, -1).voice[0].start, 0);
  assert.equal(moveVoiceLine(a, id, 1.013).voice[0].start, 1);
});
test('caption text is trimmed and capped, captions can be switched', () => {
  const [a, id] = addLine(anim(), 0);
  assert.equal(setVoiceText(a, id, '  hi  ').voice[0].text, 'hi');
  assert.equal(setVoiceText(a, id, 'x'.repeat(300)).voice[0].text.length, 200);
  assert.equal(setCaptions(a, true).captions, true);
});
test('removing a character removes their lines and keeps the others pointing at the right character', () => {
  let a = voiced(); [a] = addLine(a, 0); [a] = addLine(a, 1); [a] = addLine(a, 2);
  const next = dropCast(a, 0);
  assert.deepEqual(next.voice.map(l => [l.clipId, l.castIndex]), [['c1', 0], ['c2', 1]]);
});
test('voice edits never mutate their input', () => {
  const [a, id] = addLine(voiced(), 1); const copy = structuredClone(a);
  moveVoiceLine(a, id, 2); setVoiceText(a, id, 'x'); removeVoiceLine(a, id); setCaptions(a, true); dropCast(a, 0);
  assert.deepEqual(a, copy);
});
test('a key added while someone talks does not store the lip-sync shape', () => {
  const [a] = addLine(anim(), 0, 0);
  const k = rotate(a, 0, 'head', 5, 0.5).cast[0].keys.find(k => k.t === 0.5);
  assert.equal('talk' in k.pose, false);
});

import { applyPose, setBoneRotation, setOnTwos } from '../../engine/edit.js';
import { POSES } from '../../engine/poses3d.js';
test('a pose preset sets its bones on the key at the playhead and keeps the rest', () => {
  const a = anim(); a.cast[0].keys[0].pose.parts = { 'head.y': 15 };
  const k = applyPose(a, 0, 'stand', 0).cast[0].keys[0];
  assert.equal(k.pose.parts['leftUpperArm.z'], POSES.stand.parts['leftUpperArm.z']);
  assert.equal(k.pose.parts['head.y'], 15);
  assert.equal(applyPose(a, 0, 'nope', 0), a);
});
test('bone rotations are stored as flat parts and on twos can be switched', () => {
  const k = setBoneRotation(anim(), 0, 'leftLowerArm', 'x', -30, 1).cast[0].keys.find(k => k.t === 1);
  assert.equal(k.pose.parts['leftLowerArm.x'], -30);
  assert.equal(setOnTwos(anim(), true).onTwos, true);
});
