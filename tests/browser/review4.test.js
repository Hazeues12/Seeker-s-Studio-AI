// Fixes from the milestone 4 review: each test reproduces one finding.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const run = async (fn, opts = {}) => { const s = await openStudio({ media: true, ...opts }); try { await fn(s.page, s); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
function wav(secs, sr = 48000) {
  const n = Math.round(secs * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(16000 * Math.sin((2 * Math.PI * 220 * i) / sr)), 44 + i * 2);
  return buf;
}
const clipCount = page => page.evaluate(() => new Promise(resolve => {
  const req = indexedDB.open('seeker_studio_anim_v1');
  req.onsuccess = () => { const r = req.result.transaction('audio').objectStore('audio').count(); r.onsuccess = () => { req.result.close(); resolve(r.result); }; };
}));

test('a voice line finished during an export waits until the export is over', () => run(async page => {
  await waitReady(page);
  await page.evaluate(() => { const s = globalThis.seekerAnimate; s.exporting = true; s.exportDone = new Promise(r => { globalThis.finishExport = r; }); });
  await page.setInputFiles('#import-voice', { name: 'a.wav', mimeType: 'audio/wav', buffer: wav(1) });
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => (globalThis.seekerAnimate.anim.voice ?? []).length), 0);
  await page.evaluate(() => { globalThis.seekerAnimate.exporting = false; globalThis.finishExport(); });
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.voice?.length === 1, null, { timeout: 5000 });
}));

test('the voice controls stay off until the page has finished starting', () => run(async page => {
  const early = await page.evaluate(() => globalThis.voiceControlsAtStart);
  assert.deepEqual(early, { record: true, import: true, captions: true });
  await waitReady(page);
  assert.equal(await page.isDisabled('#record-voice'), false);
  assert.equal(await page.isDisabled('#import-voice'), false);
}, { init: () => document.addEventListener('DOMContentLoaded', () => {
  const off = id => document.getElementById(id).disabled;
  globalThis.voiceControlsAtStart = { record: off('record-voice'), import: off('import-voice'), captions: off('captions') };
}) }));

test('the recordings of a damaged saved shot are kept', () => run(async page => {
  await waitReady(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('seeker_studio_anim_v1');
    req.onsuccess = () => {
      const tx = req.result.transaction(['animations', 'audio'], 'readwrite');
      tx.objectStore('animations').put({ id: 'shot-1', duration: 6, fps: 24, width: 1280, height: 720, camera: [], cast: [{ rigId: 'seeker', keys: [] }], voice: [{ id: 'voice-1', clipId: 'c1', castIndex: 0, start: 0, duration: 1, cues: [] }] });
      tx.objectStore('audio').put({ id: 'c1', blob: new Blob([new Uint8Array(10)]), mime: 'audio/wav', duration: 1 });
      tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  }));
  await page.reload(); await waitReady(page);
  await page.waitForFunction(() => document.body.dataset.pruned === 'yes');
  assert.equal(await clipCount(page), 1);
}));

test('Save a copy is a data URL, not a blob: URL', () => run(async page => {
  await waitReady(page);
  await page.setInputFiles('#import-voice', { name: 'a.wav', mimeType: 'audio/wav', buffer: wav(0.5) });
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.voice?.length === 1);
  await page.waitForFunction(() => document.getElementById('save-voice').href.startsWith('data:audio/wav'), null, { timeout: 5000 });
  assert.equal(await page.getAttribute('#save-voice', 'download'), 'voice-1.wav');
}));

test('an old Studio tab gives way when a newer one upgrades storage', () => run(async page => {
  await waitReady(page);
  const opened = await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('seeker_studio_anim_v1', 99);
    req.onsuccess = () => { req.result.close(); resolve('opened'); };
    req.onblocked = () => resolve('blocked');
    req.onerror = () => resolve('error');
  }));
  assert.equal(opened, 'opened');
}));

test('when the sound mix fails the export says the video is silent', () => run(async page => {
  await waitReady(page);
  await page.setInputFiles('#import-voice', { name: 'a.wav', mimeType: 'audio/wav', buffer: wav(0.5) });
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.voice?.length === 1);
  await page.evaluate(() => { OfflineAudioContext.prototype.startRendering = () => Promise.reject(new Error('out of memory')); });
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  assert.match(await page.textContent('#export-status'), /This browser can't add the sound; the video is silent\./);
}));

test('Play asks iPhone Safari to play sound even with the silent switch on', () => run(async page => {
  await waitReady(page);
  await page.click('#play'); await page.click('#play');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
}, { init: () => { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true }); } }));
