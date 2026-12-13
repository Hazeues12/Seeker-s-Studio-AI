import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady, setFrame, snapshot } from './harness.js';

const withVoice = async fn => { const s = await openStudio({ media: true }); try { await waitReady(s.page); await fn(s.page, s); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const saved = page => page.waitForFunction(() => document.body.dataset.saved === 'yes', null, { timeout: 5000 });
const reload = async page => { await page.reload(); await waitReady(page); };
const lines = page => page.evaluate(() => globalThis.seekerAnimate.anim.voice ?? []);
const clipCount = page => page.evaluate(() => new Promise((resolve, reject) => {
  const req = indexedDB.open('seeker_studio_anim_v1');
  req.onsuccess = () => { const r = req.result.transaction('audio').objectStore('audio').count(); r.onsuccess = () => { req.result.close(); resolve(r.result); }; r.onerror = () => reject(r.error); };
  req.onerror = () => reject(req.error);
}));

// 16-bit mono PCM WAV of a sine tone, made in Node.
function wav(secs, { freq = 220, amp = 0.5, sr = 48000 } = {}) {
  const n = Math.round(secs * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(amp * 32767 * Math.sin((2 * Math.PI * freq * i) / sr)), 44 + i * 2);
  return buf;
}
const importVoice = async (page, buffer = wav(1), name = 'line.wav', mimeType = 'audio/wav') => {
  const before = (await lines(page)).length;
  await page.setInputFiles('#import-voice', { name, mimeType, buffer });
  await page.waitForFunction(n => (globalThis.seekerAnimate.anim.voice?.length ?? 0) > n || /couldn't|up to|too big/.test(document.getElementById('voice-status').textContent), before, { timeout: 10000 });
};
const selectLine = page => page.click('.track[data-track="voice"] .clip.voice');

test('an imported voice line moves the mouth at the playhead', () => withVoice(async page => {
  await importVoice(page);
  const [line] = await lines(page);
  assert.equal(line.castIndex, 0); assert.equal(line.start, 0); assert.ok(Math.abs(line.duration - 1) < 0.01);
  assert.ok(line.cues.some(c => c.shape !== 'X'));
  assert.equal(await page.locator('.track[data-track="voice"] .clip.voice').count(), 1);
  await setFrame(page, 12);
  const talking = await snapshot(page);
  await selectLine(page);
  await page.click('#delete-selection');
  await setFrame(page, 12);
  assert.notEqual(await snapshot(page), talking);
  assert.equal((await lines(page)).length, 0);
}));

test('a recorded voice line is added from the microphone', () => withVoice(async page => {
  await page.click('#record-voice');
  await page.waitForFunction(() => document.getElementById('record-voice').textContent.includes('Stop'));
  await page.waitForTimeout(1200);
  await page.click('#record-voice');
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.voice?.length === 1, null, { timeout: 10000 });
  const [line] = await lines(page);
  assert.ok(line.duration > 0.5, 'duration ' + line.duration);
  assert.match(await page.textContent('#record-voice'), /Record/);
}));

test('caption text shows on the picture when captions are on, and everything survives a reload', () => withVoice(async page => {
  await importVoice(page);
  await selectLine(page);
  await page.fill('#voice-text', 'We fly tonight!');
  await page.locator('#voice-text').blur();
  await setFrame(page, 12);
  const off = await snapshot(page);
  await page.check('#captions');
  await setFrame(page, 12);
  assert.notEqual(await snapshot(page), off);
  await saved(page);
  await reload(page);
  const [line] = await lines(page);
  assert.equal(line.text, 'We fly tonight!');
  assert.equal(await page.isChecked('#captions'), true);
  assert.doesNotMatch(await page.textContent('.track[data-track="voice"]'), /sound missing/);
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.voiceBuffers.size), 1);
}));

test('a line whose sound is gone says so, and play and export still work', () => withVoice(async page => {
  await importVoice(page);
  await saved(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('seeker_studio_anim_v1');
    req.onsuccess = () => { const tx = req.result.transaction('audio', 'readwrite'); tx.objectStore('audio').clear(); tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
    req.onerror = () => reject(req.error);
  }));
  await reload(page);
  assert.match(await page.textContent('.track[data-track="voice"]'), /\(sound missing\)/);
  await page.click('#play'); await page.waitForTimeout(300); await page.click('#play');
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  assert.match(await page.textContent('#export-status'), /Done/);
}));

test('a file that is not sound, or is too long, gives a plain message and adds nothing', () => withVoice(async page => {
  await importVoice(page, Buffer.from('hello, not audio'), 'notes.txt', 'text/plain');
  assert.equal(await page.textContent('#voice-status'), "This sound couldn't be opened. Try an M4A, MP3 or WAV file.");
  await importVoice(page, wav(61, { sr: 8000 }));
  assert.equal(await page.textContent('#voice-status'), 'Voice lines can be up to 60 seconds.');
  assert.equal((await lines(page)).length, 0);
  assert.equal(await clipCount(page), 0);
}));

test('the exported MP4 carries the voice', () => withVoice(async page => {
  await importVoice(page);
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  const hasAudio = await page.evaluate(async () => {
    const M = globalThis.Mediabunny;
    const input = new M.Input({ source: new M.BlobSource(globalThis.seekerAnimate.lastExport), formats: M.ALL_FORMATS });
    return !!(await input.getPrimaryAudioTrack());
  });
  assert.equal(hasAudio, true);
}));

test('earlier and later move a line by a quarter second, and undo puts it back', () => withVoice(async page => {
  await setFrame(page, 24);
  await importVoice(page);
  await selectLine(page);
  await page.click('#voice-later');
  assert.equal((await lines(page))[0].start, 1.25);
  await page.click('#voice-earlier'); await page.click('#voice-earlier');
  assert.equal((await lines(page))[0].start, 0.75);
  await page.click('#undo');
  assert.equal((await lines(page))[0].start, 1);
  assert.match(await page.getAttribute('#save-voice', 'download'), /^voice-1\.wav$/);
}));

test('a sound only used by an undone line is cleaned up on the next visit', () => withVoice(async page => {
  await importVoice(page);
  assert.equal(await clipCount(page), 1);
  await page.click('#undo');
  await saved(page);
  assert.equal(await clipCount(page), 1); // kept while this visit could still redo it
  await reload(page);
  await page.waitForFunction(() => document.body.dataset.pruned === 'yes', null, { timeout: 5000 });
  assert.equal(await clipCount(page), 0);
}));
