import test from 'node:test'; import assert from 'node:assert/strict';
import { talkAt, captionAt, MAX_VOICE_SECONDS } from '../../engine/voice.js';

const cues = [{ t: 0, shape: 'X' }, { t: 0.5, shape: 'D' }, { t: 1, shape: 'A' }];
const line = (id, castIndex, start, duration, text = '') => ({ id, clipId: 'c-' + id, castIndex, start, duration, cues, text });
const anim = (voice, captions = true) => ({ duration: 4, fps: 24, voice, captions });

test('the speaker follows the cues while the line plays', () => {
  const a = anim([line('v1', 0, 1, 2)]);
  assert.equal(talkAt(a, 0, 1.25), 'X');
  assert.equal(talkAt(a, 0, 1.6), 'D');
  assert.equal(talkAt(a, 0, 2.5), 'A');
  assert.equal(talkAt(a, 1, 1.6), null);
});
test('nobody talks before the line or once it has ended', () => {
  const a = anim([line('v1', 0, 1, 2)]);
  assert.equal(talkAt(a, 0, 0.99), null);
  assert.equal(talkAt(a, 0, 3), null);
});
test('a line running past the shot end stops at the end', () => {
  const a = anim([line('v1', 0, 3, 5)]);
  assert.equal(talkAt(a, 0, 3.9), 'D');
  assert.equal(talkAt(a, 0, 4), null);
});
test('the line that started last wins', () => {
  const a = anim([line('v1', 0, 0, 3), { ...line('v2', 0, 1, 1), cues: [{ t: 0, shape: 'F' }] }]);
  assert.equal(talkAt(a, 0, 1.5), 'F');
  assert.equal(talkAt(a, 0, 2.5), 'A');
});
test('captions show the active line text only when switched on', () => {
  assert.equal(captionAt(anim([line('v1', 0, 1, 2, '  Hello  ')]), 1.5), 'Hello');
  assert.equal(captionAt(anim([line('v1', 0, 1, 2, 'Hello')], false), 1.5), null);
  assert.equal(captionAt(anim([line('v1', 0, 1, 2, '   ')]), 1.5), null);
  assert.equal(captionAt(anim([line('v1', 0, 1, 2, 'Hello')]), 0.5), null);
});
test('shots without voice lines are quiet', () => {
  assert.equal(talkAt({ duration: 4, fps: 24 }, 0, 1), null);
  assert.equal(captionAt({ duration: 4, fps: 24, captions: true }, 1), null);
  assert.equal(MAX_VOICE_SECONDS, 60);
});
