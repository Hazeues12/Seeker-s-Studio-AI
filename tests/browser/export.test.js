import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page, s); } finally { await s.close(); } };

test('exports a playable 6 second 1280x720 mp4', () => withStudio(async (page, s) => {
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  assert.equal(await page.getAttribute('#download', 'download'), 'seeker-shot-1.mp4');
  const info = await page.evaluate(async () => {
    const M = globalThis.Mediabunny, blob = globalThis.seekerAnimate.lastExport;
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    return { type: blob.type, duration: await input.computeDuration(), w: track.displayWidth, h: track.displayHeight };
  });
  assert.equal(info.type, 'video/mp4');
  assert.ok(Math.abs(info.duration - 6) < 0.1, 'duration ' + info.duration);
  assert.deepEqual([info.w, info.h], [1280, 720]);
  assert.match(await page.textContent('#export-status'), /Done/);
  assert.deepEqual(s.problems, []);
}));

test('progress reaches 100 and never goes backwards', () => withStudio(async page => {
  const seen = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const seen = [];
    await exportMp4(globalThis.seekerAnimate.stage, { ...globalThis.seekerAnimate.anim, duration: 1 }, { onProgress: p => seen.push(p) });
    return seen;
  });
  assert.equal(seen.at(-1), 100);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1]);
}));

test('refuses shots over 5 minutes before starting the encoder', () => withStudio(async page => {
  const r = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const M = globalThis.Mediabunny;
    let made = 0; const media = { ...M, Output: class extends M.Output { constructor(...a) { made++; super(...a); } } };
    try { await exportMp4(globalThis.seekerAnimate.stage, { ...globalThis.seekerAnimate.anim, duration: 301 }, { media }); return { made }; }
    catch (e) { return { made, message: e.message }; }
  });
  assert.match(r.message ?? '', /up to 5 minutes/);
  assert.equal(r.made, 0);
}));

test('plain message when the browser cannot encode H.264', () => withStudio(async page => {
  const message = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js');
    const media = { ...globalThis.Mediabunny, canEncodeVideo: async () => false };
    try { await exportMp4(globalThis.seekerAnimate.stage, globalThis.seekerAnimate.anim, { media }); return 'resolved'; }
    catch (e) { return e.message; }
  });
  assert.equal(message, 'This browser cannot encode H.264 MP4. Try opening Studio in Safari or Chrome.');
}));

test('cancel stops the export', () => withStudio(async page => {
  const message = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const ctl = new AbortController();
    try { await exportMp4(globalThis.seekerAnimate.stage, globalThis.seekerAnimate.anim, { signal: ctl.signal, onProgress: () => ctl.abort() }); return 'resolved'; }
    catch (e) { return e.message; }
  });
  assert.equal(message, 'Export cancelled.');
}));

test('export restores the frame that was on screen', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(72));
  const before = await page.evaluate(() => document.querySelector('#stage canvas').toDataURL());
  await page.click('#export');
  await page.waitForSelector('#download:not([hidden])', { timeout: 60000 });
  assert.equal(await page.evaluate(() => document.querySelector('#stage canvas').toDataURL()), before);
  assert.equal(await page.inputValue('#scrub'), '72');
}));

test('exported frames contain the picture, not black', () => withStudio(async page => {
  const stats = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const M = globalThis.Mediabunny;
    const blob = await exportMp4(globalThis.seekerAnimate.stage, { ...globalThis.seekerAnimate.anim, duration: 3.5 });
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const sink = new M.CanvasSink(await input.getPrimaryVideoTrack(), { poolSize: 1 });
    const { canvas } = await sink.getCanvas(3);
    const g = canvas.getContext('2d'); const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
    const colours = new Set(); let bright = 0;
    for (let i = 0; i < d.length; i += 4 * 499) { colours.add((d[i] >> 4) + ',' + (d[i+1] >> 4) + ',' + (d[i+2] >> 4)); if (d[i] > 200 && d[i+2] > 120) bright++; }
    return { distinct: colours.size, bright };
  });
  assert.ok(stats.distinct > 5, 'distinct colours ' + stats.distinct);
  assert.ok(stats.bright > 0, 'pink moon pixels ' + stats.bright);
}));

// Built inside the page (the CSP forbids eval, so the helper can't be passed in as text).
const TONE = () => {
  globalThis.tone = async seconds => {
    const sr = 48000, ctx = new OfflineAudioContext(2, seconds * sr, sr), osc = ctx.createOscillator();
    osc.connect(ctx.destination); osc.start(0); return ctx.startRendering();
  };
};

test('voice sound goes into the MP4 as an audio track', () => withStudio(async page => {
  await page.evaluate(TONE);
  const info = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const M = globalThis.Mediabunny;
    let silent = 0;
    const blob = await exportMp4(globalThis.seekerAnimate.stage, globalThis.seekerAnimate.anim, { audio: await tone(2), onSilent: () => silent++ });
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    return { hasAudio: !!track, codec: track?.codec, duration: await input.computeDuration(), silent };
  });
  assert.equal(info.hasAudio, true, 'no audio track');
  assert.ok(['aac', 'opus'].includes(info.codec), info.codec);
  assert.ok(Math.abs(info.duration - 6) < 0.15, 'duration ' + info.duration);
  assert.equal(info.silent, 0);
}));

test('without an audio encoder the export is silent and says so', () => withStudio(async page => {
  await page.evaluate(TONE);
  const info = await page.evaluate(async () => {
    const { exportMp4 } = await import('/engine/export.js'); const M = globalThis.Mediabunny;
    const media = { ...M, getFirstEncodableAudioCodec: async () => null };
    let silent = 0;
    const blob = await exportMp4(globalThis.seekerAnimate.stage, { ...globalThis.seekerAnimate.anim, duration: 1 }, { audio: await tone(1), media, onSilent: () => silent++ });
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    return { hasAudio: !!(await input.getPrimaryAudioTrack()), silent, type: blob.type };
  });
  assert.deepEqual(info, { hasAudio: false, silent: 1, type: 'video/mp4' });
}));
