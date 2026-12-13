import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio } from './harness.js';

const withBlank = async fn => { const s = await openStudio({ path: '/package.json' }); try { await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };

// Page-side helper: 16-bit PCM WAV bytes of a sine tone.
const WAV = () => {
  globalThis.wav = (secs, freq = 440, amp = 0.5, sr = 48000) => {
    const n = Math.round(secs * sr), view = new DataView(new ArrayBuffer(44 + n * 2));
    const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, Math.round(amp * 32767 * Math.sin((2 * Math.PI * freq * i) / sr)), true);
    return new Blob([view.buffer], { type: 'audio/wav' });
  };
};

test('a WAV voice clip decodes, and junk gives the plain message', () => withBlank(async page => {
  await page.evaluate(WAV);
  const result = await page.evaluate(async () => {
    const { decodeClip, AUDIO_ERROR } = await import('/engine/audio.js');
    const buffer = await decodeClip(wav(0.5));
    const error = await decodeClip(new Blob(['nope'])).then(() => null, e => e.message);
    return { duration: buffer.duration, error, AUDIO_ERROR };
  });
  assert.ok(Math.abs(result.duration - 0.5) < 0.01, String(result.duration));
  assert.equal(result.error, "This sound couldn't be opened. Try an M4A, MP3 or WAV file.");
  assert.equal(result.AUDIO_ERROR, result.error);
}));

test('the mix places each line at its start and ends with the shot', () => withBlank(async page => {
  await page.evaluate(WAV);
  const result = await page.evaluate(async () => {
    const { decodeClip, mixVoice } = await import('/engine/audio.js');
    const buffers = new Map([['c1', await decodeClip(wav(0.5))]]);
    const shot = voice => ({ duration: 2, fps: 24, voice });
    const rms = (buf, from, to) => { const d = buf.getChannelData(0); let s = 0; const a = Math.round(from * buf.sampleRate), b = Math.round(to * buf.sampleRate); for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
    const mix = await mixVoice(shot([{ id: 'v1', clipId: 'c1', castIndex: 0, start: 1, duration: 0.5, cues: [] }]), buffers);
    const late = await mixVoice(shot([{ id: 'v1', clipId: 'c1', castIndex: 0, start: 1.8, duration: 0.5, cues: [] }]), buffers);
    const missing = await mixVoice(shot([{ id: 'v1', clipId: 'gone', castIndex: 0, start: 0, duration: 0.5, cues: [] }]), buffers);
    const none = await mixVoice(shot([]), buffers);
    return { channels: mix.numberOfChannels, length: mix.length, before: rms(mix, 0, 0.9), during: rms(mix, 1.1, 1.4), after: rms(mix, 1.6, 2), lateLength: late.length, missing, none };
  });
  assert.equal(result.channels, 2); assert.equal(result.length, 96000);
  assert.ok(result.before < 0.001, 'before ' + result.before);
  assert.ok(result.during > 0.1, 'during ' + result.during);
  assert.ok(result.after < 0.001, 'after ' + result.after);
  assert.equal(result.lateLength, 96000);
  assert.equal(result.missing, null); assert.equal(result.none, null);
}));

test('the preview player starts and stops cleanly', () => withBlank(async page => {
  await page.evaluate(WAV);
  const result = await page.evaluate(async () => {
    const { decodeClip, createPlayer } = await import('/engine/audio.js');
    const buffers = new Map([['c1', await decodeClip(wav(1))]]);
    const anim = { duration: 2, fps: 24, voice: [{ id: 'v1', clipId: 'c1', castIndex: 0, start: 0.5, duration: 1, cues: [] }, { id: 'v2', clipId: 'gone', castIndex: 0, start: 0, duration: 1, cues: [] }] };
    const player = createPlayer();
    await player.play(anim, buffers, 0.75);
    const during = player.playing;
    player.stop();
    player.stop();
    return { during, after: player.playing };
  });
  assert.deepEqual(result, { during: true, after: false });
}));
