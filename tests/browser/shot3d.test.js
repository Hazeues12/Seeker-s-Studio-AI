import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady, setFrame } from './harness.js';

const withPage = async (fn, viewport) => {
  const s = await openStudio();
  try {
    if (viewport) await s.page.setViewportSize(viewport);
    await waitReady(s.page); await fn(s.page, s); assert.deepEqual(s.problems, []);
  } finally { await s.close(); }
};
const ready3d = page => page.waitForFunction(() => document.body.dataset.shotMode === '3d' && document.body.dataset.stage === 'ready', null, { timeout: 20000 });
const ready2d = page => page.waitForFunction(() => document.body.dataset.shotMode === '2d' && document.body.dataset.stage === 'ready', null, { timeout: 20000 });
const to3d = async page => { await page.click('[data-shot="3d"]'); await ready3d(page); };
const A = (page, fn, arg) => page.evaluate(fn, arg);
const saved = page => page.waitForFunction(() => document.body.dataset.saved === 'yes', null, { timeout: 5000 });
const keyAt0 = page => A(page, () => globalThis.seekerAnimate.anim.cast[0].keys.find(k => k.t === 0));
// Head crop of the 3D canvas, for checking the mouth and face.
const headCrop = page => A(page, () => {
  const { stage } = globalThis.seekerAnimate; const p = stage.jointOnStage(0, 'head');
  const c = document.createElement('canvas'); c.width = c.height = 120;
  c.getContext('2d').drawImage(stage.canvas, p.x - 60, p.y - 60, 120, 120, 0, 0, 120, 120); return c.toDataURL();
});
const frameShot = page => A(page, () => globalThis.seekerAnimate.stage.canvas.toDataURL());

function wav(secs, { freq = 220, amp = 0.5, sr = 48000 } = {}) {
  const n = Math.round(secs * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(amp * 32767 * Math.sin((2 * Math.PI * freq * i) / sr) * (i % 9600 < 6000 ? 1 : 0.05)), 44 + i * 2);
  return buf;
}
const importVoice = async page => {
  await page.setInputFiles('#import-voice', { name: 'line.wav', mimeType: 'audio/wav', buffer: wav(1.5) });
  await page.waitForFunction(() => (globalThis.seekerAnimate.anim.voice?.length ?? 0) > 0, null, { timeout: 10000 });
};

test('switching between the 2D and 3D shots keeps each one and its undo separate', () => withPage(async page => {
  assert.equal(await page.getAttribute('[data-shot="2d"]', 'aria-pressed'), 'true');
  await page.click('[data-fx="impactFlash"]');
  await to3d(page);
  assert.equal(await page.getAttribute('[data-shot="3d"]', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#cast'), /Seeker 3D/);
  assert.equal(await A(page, () => globalThis.seekerAnimate.anim.id), 'shot-3d-1');
  assert.ok(await page.isDisabled('#undo'), '2D undo leaked into the 3D shot');
  await page.click('[data-pose="point"]');
  await page.click('[data-shot="2d"]'); await ready2d(page);
  const two = await A(page, () => ({ id: globalThis.seekerAnimate.anim.id, fx: globalThis.seekerAnimate.anim.fx.length }));
  assert.deepEqual(two, { id: 'shot-1', fx: 1 });
  assert.ok(await page.isDisabled('#undo'));
  await to3d(page);
  assert.equal((await keyAt0(page)).pose.parts['rightUpperArm.y'], -60, 'the 3D pose was lost');
}));

test('dragging a joint poses it, presets and faces are saved on the key, undo restores', () => withPage(async page => {
  await to3d(page);
  const before = await keyAt0(page);
  const p = await A(page, () => {
    const { stage } = globalThis.seekerAnimate; const j = stage.jointOnStage(0, 'leftHand'); const box = stage.canvas.getBoundingClientRect();
    return { x: box.left + j.x * box.width / 1280, y: box.top + j.y * box.height / 720 };
  });
  await page.mouse.move(p.x, p.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(p.x + i * 10, p.y);
  await page.mouse.up();
  const after = await keyAt0(page);
  const changed = ['leftHand.z', 'leftLowerArm.z', 'leftUpperArm.z'].some(k => (after.pose.parts[k] ?? 0) !== (before.pose.parts[k] ?? 0));
  assert.ok(changed, JSON.stringify(after.pose.parts));
  await page.click('#undo');
  assert.deepEqual(await keyAt0(page), before);
  await page.click('[data-pose="point"]');
  assert.equal((await keyAt0(page)).pose.parts['rightUpperArm.y'], -60);
  await page.click('.track[data-track^="cast"] .key >> nth=0');
  await page.selectOption('[data-face]', 'happy');
  assert.equal((await keyAt0(page)).pose.swaps.face, 'happy');
}));

test('a voice line moves the 3D mouth, on twos holds poses, and the 3D shot exports with sound', () => withPage(async page => {
  await to3d(page);
  await importVoice(page);
  await setFrame(page, 6);
  const talking = await headCrop(page);
  await page.click('.track[data-track="voice"] .clip.voice'); await page.click('#delete-selection');
  await setFrame(page, 6);
  assert.notEqual(await headCrop(page), talking, 'the mouth did not move with the voice');
  await page.click('#undo'); // the line is back for the export
  assert.ok(await page.isChecked('#on-twos'));
  // The camera keeps moving on twos, so compare the character poses the stage is drawing.
  const poses = () => A(page, async () => {
    const { evaluate } = await import('/engine/timeline.js'); const a = globalThis.seekerAnimate.anim;
    return [38, 39].map(f => JSON.stringify(evaluate(a, f / 24).cast[0].parts));
  });
  const [f1, f2] = await poses();
  assert.equal(f1, f2, 'on twos should hold frames 38 and 39');
  await page.uncheck('#on-twos');
  assert.equal(await A(page, () => globalThis.seekerAnimate.anim.onTwos), false);
  const [g1, g2] = await poses();
  assert.notEqual(g1, g2);
  await page.click('#export');
  assert.ok(await page.isDisabled('[data-shot="2d"]'), 'shot switch must be off while exporting');
  await page.waitForSelector('#download:not([hidden])', { timeout: 90000 });
  const info = await A(page, async () => {
    const M = globalThis.Mediabunny, input = new M.Input({ source: new M.BlobSource(globalThis.seekerAnimate.lastExport), formats: M.ALL_FORMATS });
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    return { w: v.displayWidth, h: v.displayHeight, audio: !!a };
  });
  assert.deepEqual(info, { w: 1280, h: 720, audio: true });
  assert.equal(await page.getAttribute('#download', 'download'), 'seeker-shot-3d-1.mp4');
}));

test('the 3D shot comes back after a reload with its pose, face, voice and on twos', () => withPage(async page => {
  await to3d(page);
  await page.click('[data-pose="fight"]');
  await page.click('.track[data-track^="cast"] .key >> nth=0');
  await page.selectOption('[data-face]', 'angry');
  await importVoice(page);
  await page.uncheck('#on-twos');
  await saved(page);
  await page.reload(); await ready3d(page);
  const k = await keyAt0(page);
  assert.equal(k.pose.parts['hips.y'], 20); assert.equal(k.pose.swaps.face, 'angry');
  assert.equal(await A(page, () => globalThis.seekerAnimate.anim.voice.length), 1);
  assert.equal(await A(page, () => globalThis.seekerAnimate.voiceBuffers.size), 1);
  assert.equal(await page.isChecked('#on-twos'), false);
}));

test('a deleted 3D character opens as a stand-in and the shot still plays and exports', () => withPage(async page => {
  await to3d(page);
  await A(page, async () => {
    const { openStore, saveAnimation } = await import('/engine/store.js');
    const db = await openStore(); const a = structuredClone(globalThis.seekerAnimate.anim);
    a.cast.push({ rigId: 'model-gone', keys: [{ t: 0, ease: 'linear', pose: { x: 900, y: 540, scale: 1, flip: false, parts: {} } }] });
    a.duration = 1; await saveAnimation(db, a); db.close();
  });
  await page.reload(); await ready3d(page);
  assert.match(await page.textContent('#save-status'), /A 3D character in this shot was deleted, so a stand-in is showing in their place\./);
  await page.click('#play'); await page.waitForTimeout(300); await page.click('#play');
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
}));

test('on a phone the 3D shot controls are finger sized and the shot switch is on screen', () => withPage(async page => {
  await to3d(page);
  const small = await A(page, () => [...document.querySelectorAll('#shot-switch button, #pose3d button, #pose3d select, #pose3d label, [data-face]')]
    .filter(el => el.offsetParent).filter(el => el.getBoundingClientRect().height < 44).map(el => el.outerHTML.slice(0, 80)));
  assert.deepEqual(small, []);
  const box = await page.locator('#shot-switch').boundingBox();
  assert.ok(box && box.y + box.height <= 844, 'shot switch below the fold');
  assert.match(await page.textContent('.hint'), /Drag a joint to pose it/);
}, { width: 390, height: 844 }));
