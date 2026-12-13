import test from 'node:test'; import assert from 'node:assert/strict';
import { analyseSpeech } from '../../engine/lipsync.js';

const SR = 48000;
const tone = (freq, amp, secs, sr = SR) => Float32Array.from({ length: Math.round(secs * sr) }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / sr));
const ramp = (freq, from, to, secs, sr = SR) => {
  const n = Math.round(secs * sr);
  return Float32Array.from({ length: n }, (_, i) => (from + ((to - from) * i) / n) * Math.sin((2 * Math.PI * freq * i) / sr));
};
const noise = (amp, secs, sr = SR) => {
  let seed = 12345;
  return Float32Array.from({ length: Math.round(secs * sr) }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return amp * (seed / 2 ** 31 - 1); });
};
const concat = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

test('silence is one X cue', () => assert.deepEqual(analyseSpeech(new Float32Array(SR), SR), [{ t: 0, shape: 'X' }]));
test('a very quiet hum is still silence', () => assert.deepEqual(analyseSpeech(tone(220, 0.005, 1), SR), [{ t: 0, shape: 'X' }]));
test('a loud steady low vowel is wide open', () => assert.deepEqual(analyseSpeech(tone(220, 0.5, 1), SR).map(c => c.shape), ['D']));
test('hiss is the clenched B shape', () => assert.ok(analyseSpeech(noise(0.5, 1), SR).every(c => c.shape === 'B')));
test('speech after a pause starts on the right frame', () => {
  assert.deepEqual(analyseSpeech(concat(new Float32Array(SR / 2), tone(220, 0.5, 0.5)), SR), [{ t: 0, shape: 'X' }, { t: 0.5, shape: 'D' }]);
});
test('a rising voice opens through smaller shapes first', () => {
  const shapes = analyseSpeech(ramp(220, 0.05, 0.5, 2), SR).map(c => c.shape);
  assert.notEqual(shapes[0], 'D'); assert.equal(shapes.at(-1), 'D'); assert.ok(!shapes.slice(1).includes('X'), shapes.join());
});
test('a shape must hold at least 2 frames', () => {
  const cues = analyseSpeech(concat(tone(220, 0.5, 0.5), noise(0.5, 1 / 24), tone(220, 0.5, 0.5)), SR);
  assert.deepEqual(cues.map(c => c.shape), ['D', 'B', 'D']);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t - cues[i - 1].t >= 2 / 24 - 1e-6, JSON.stringify(cues));
});
test('a voice whose loudness rises and falls keeps moving the mouth', () => {
  const wobble = Float32Array.from({ length: SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / SR) * (0.3 + 0.7 * Math.abs(Math.sin(i / 3000))));
  const cues = analyseSpeech(wobble, SR);
  assert.ok(new Set(cues.map(c => c.shape)).size >= 2, JSON.stringify(cues));
  assert.ok(cues.length >= 5, JSON.stringify(cues));
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t - cues[i - 1].t >= 2 / 24 - 1e-6);
});
test('cue times sit on frame boundaries', () => {
  for (const c of analyseSpeech(ramp(220, 0.05, 0.5, 2), SR)) assert.ok(Math.abs(c.t * 24 - Math.round(c.t * 24)) < 1e-4);
});
test('an empty clip is silence', () => assert.deepEqual(analyseSpeech(new Float32Array(0), SR), [{ t: 0, shape: 'X' }]));
