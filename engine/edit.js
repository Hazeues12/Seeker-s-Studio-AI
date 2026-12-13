// Seeker Studio animation engine: pure editing operations.
// Every function returns a NEW animation and never mutates its input, so undo is a stack of snapshots.
import { evaluate } from './timeline.js';
import { FX_TYPES } from './fx.js';
import { POSES, partKey } from './poses3d.js';

const clone = value => structuredClone(value);

export const snapTime = (anim, t) => Math.round(t * anim.fps) / anim.fps;

export function keyIndexAt(keys, t, fps) {
  return keys.findIndex(key => Math.abs(key.t - t) < 0.5 / fps);
}

// Returns [nextAnim, key] where key is the (possibly new) key of cast member `castIndex` at time t.
function keyAtPlayhead(anim, castIndex, t) {
  const next = clone(anim);
  const keys = next.cast[castIndex].keys;
  const time = snapTime(anim, t);
  let index = keyIndexAt(keys, time, anim.fps);
  if (index < 0) {
    const { rigId, blink, swaps, talk, ...pose } = evaluate(anim, time).cast[castIndex];
    keys.push({ t: time, ease: 'easeInOut', pose });
    keys.sort((a, b) => a.t - b.t);
    index = keys.findIndex(key => key.t === time);
  }
  return [next, keys[index]];
}

export function setPartRotation(anim, castIndex, partId, degrees, t) {
  const [next, key] = keyAtPlayhead(anim, castIndex, t);
  key.pose.parts = { ...key.pose.parts, [partId]: degrees };
  return next;
}

export function setPosition(anim, castIndex, x, y, t) {
  const [next, key] = keyAtPlayhead(anim, castIndex, t);
  key.pose.x = x;
  key.pose.y = y;
  return next;
}

const trackKeys = (anim, track) => (track === 'camera' ? anim.camera : anim.cast[track.cast].keys);

export function setKeyEase(anim, track, keyIndex, ease) {
  const next = clone(anim);
  trackKeys(next, track)[keyIndex].ease = ease;
  return next;
}

export function deleteKey(anim, track, keyIndex) {
  if (trackKeys(anim, track).length <= 1) return anim;
  const next = clone(anim);
  trackKeys(next, track).splice(keyIndex, 1);
  return next;
}

export function applyCameraPreset(anim, name) {
  const c = { x: anim.width / 2, y: anim.height / 2 };
  const end = anim.duration;
  const pair = (from, to) => [{ t: 0, ease: 'linear', ...c, ...from }, { t: end, ease: 'easeInOut', ...c, ...to }];
  const presets = {
    hold: () => [{ t: 0, ease: 'linear', ...c, zoom: 1 }],
    pushIn: () => pair({ zoom: 1 }, { zoom: 1.25 }),
    pullBack: () => pair({ zoom: 1.25 }, { zoom: 1 }),
    panLeft: () => pair({ x: c.x + 160, zoom: 1.15 }, { x: c.x - 160, zoom: 1.15 }),
    panRight: () => pair({ x: c.x - 160, zoom: 1.15 }, { x: c.x + 160, zoom: 1.15 })
  };
  if (!presets[name]) throw new Error('Unknown camera preset: ' + name);
  return { ...clone(anim), camera: presets[name]() };
}

export function addFx(anim, type, t) {
  const spec = FX_TYPES[type];
  if (!spec) throw new Error('Unknown effect: ' + type);
  const next = clone(anim);
  next.fx = next.fx || [];
  const number = Math.max(0, ...next.fx.map(clip => Number(String(clip.id).replace('fx-', '')) || 0)) + 1;
  const round = value => Math.round(value * 1e6) / 1e6;
  // Near the end of the shot the clip moves back, so it never ends up too short to play.
  const start = spec.length === Infinity ? 0 : Math.max(0, Math.min(snapTime(anim, t), round(anim.duration - spec.length)));
  const end = spec.length === Infinity ? anim.duration : Math.min(anim.duration, round(start + spec.length));
  next.fx.push({ id: 'fx-' + number, type, start, end, params: { ...spec.params } });
  return next;
}

export function removeFx(anim, id) {
  const next = clone(anim);
  next.fx = (next.fx || []).filter(clip => clip.id !== id);
  return next;
}

// New cast members stand at the centre, then right, left, centre… so they do not all overlap.
const CAST_SPOTS = [0.5, 0.7, 0.3];
export function addCastMember(anim, rigId, t) {
  const next = clone(anim);
  const n = next.cast.length;
  const x = Math.round(anim.width * CAST_SPOTS[n === 0 ? 0 : 1 + ((n - 1) % 2)]);
  next.cast.push({ rigId, keys: [{ t: snapTime(anim, t), ease: 'linear', pose: { x, y: 540, scale: 1.4, flip: false, parts: {} } }] });
  return next;
}

export function removeCastMember(anim, index) {
  if (anim.cast.length <= 1) return anim;
  const next = clone(anim);
  next.cast.splice(index, 1);
  if (next.voice) {
    next.voice = next.voice.filter(line => line.castIndex !== index);
    for (const line of next.voice) if (line.castIndex > index) line.castIndex--;
  }
  return next;
}

// option null stores an explicit "(automatic)", which ends any earlier choice from this key on.
export function setSwap(anim, castIndex, setId, option, t) {
  const [next, key] = keyAtPlayhead(anim, castIndex, t);
  key.pose.swaps = { ...key.pose.swaps, [setId]: option ?? null };
  return next;
}

// ---- voice lines ----
const lineStart = (anim, start) => Math.min(Math.max(0, snapTime(anim, start)), anim.duration - 1 / anim.fps);

export function addVoiceLine(anim, { clipId, castIndex, start, duration, cues, text = '' }) {
  const next = clone(anim);
  next.lastVoiceNumber = (next.lastVoiceNumber || 0) + 1;
  const id = 'voice-' + next.lastVoiceNumber;
  next.voice = [...(next.voice || []), { id, clipId, castIndex, start: lineStart(anim, start), duration, cues: clone(cues), text: String(text).trim().slice(0, 200) }];
  return [next, id];
}

const editLine = (anim, id, fn) => {
  const next = clone(anim);
  const line = (next.voice || []).find(l => l.id === id);
  if (line) fn(line);
  return next;
};
export const moveVoiceLine = (anim, id, start) => editLine(anim, id, line => { line.start = lineStart(anim, start); });
export const setVoiceText = (anim, id, text) => editLine(anim, id, line => { line.text = String(text).trim().slice(0, 200); });

export function removeVoiceLine(anim, id) {
  const next = clone(anim);
  next.voice = (next.voice || []).filter(line => line.id !== id);
  return next;
}

export function setCaptions(anim, on) {
  const next = clone(anim);
  next.captions = !!on;
  return next;
}

export function applyPose(anim, castIndex, poseName, t) {
  const pose = POSES[poseName];
  if (!pose) return anim;
  const [next, key] = keyAtPlayhead(anim, castIndex, t);
  key.pose.parts = { ...key.pose.parts, ...pose.parts };
  return next;
}

export const setBoneRotation = (anim, castIndex, bone, axis, degrees, t) =>
  setPartRotation(anim, castIndex, partKey(bone, axis), degrees, t);

export const setOnTwos = (anim, on) => ({ ...anim, onTwos: !!on });
