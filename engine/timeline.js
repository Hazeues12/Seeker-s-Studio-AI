// Seeker Studio animation engine: deterministic timeline evaluation.
// evaluate(anim, t) is pure, so the preview and the MP4 export show identical frames.
import { evaluateFx, shakeOffset, blinkAmount } from './fx.js';
import { talkAt, captionAt } from './voice.js';

const curves = {
  linear: u => u,
  easeInOut: u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  snap: u => (u < 0.7 ? 0 : 1 - Math.pow(1 - (u - 0.7) / 0.3, 3))
};

export function ease(name, u) {
  const curve = curves[name];
  if (!curve) throw new Error('Unknown ease: ' + name);
  return curve(Math.min(1, Math.max(0, u)));
}

const lerp = (a, b, k) => a + (b - a) * k;
const byTime = keys => [...keys].sort((a, b) => a.t - b.t);

// Finds the segment around t: returns [from, to, easedProgress].
function segment(keys, t) {
  const sorted = byTime(keys);
  if (!sorted.length) return null;
  if (t <= sorted[0].t) return [sorted[0], sorted[0], 0];
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return [last, last, 0];
  let i = 1;
  while (sorted[i].t < t) i++;
  const a = sorted[i - 1], b = sorted[i];
  const span = b.t - a.t;
  const u = span > 0 ? (t - a.t) / span : 1;
  return [a, b, ease(b.ease || 'linear', u)];
}

function blendPose(a, b, k, u) {
  const parts = {};
  for (const id of new Set([...Object.keys(a.parts || {}), ...Object.keys(b.parts || {})])) {
    parts[id] = lerp(a.parts?.[id] ?? 0, b.parts?.[id] ?? 0, k);
  }
  return {
    x: lerp(a.x ?? 0, b.x ?? 0, k),
    y: lerp(a.y ?? 0, b.y ?? 0, k),
    scale: lerp(a.scale ?? 1, b.scale ?? 1, k),
    flip: u >= 1 ? !!b.flip : !!a.flip,
    parts
  };
}

// Swaps step (no in-betweens): for each set, the latest key at or before t that names it.
// Before the first key the first key's swaps hold, like its pose.
function swapsAt(keys, t) {
  const sorted = byTime(keys);
  const until = Math.max(t, sorted[0]?.t ?? t);
  const swaps = {};
  for (const key of sorted) {
    if (key.t > until + 1e-9) break;
    Object.assign(swaps, key.pose?.swaps);
  }
  // null is an explicit "(automatic)": the set goes back to blink / lip sync from that key on.
  for (const id of Object.keys(swaps)) if (swaps[id] == null) delete swaps[id];
  return swaps;
}

export function evaluate(anim, t) {
  const cam = segment(anim.camera || [], t);
  const camera = cam
    ? { x: lerp(cam[0].x, cam[1].x, cam[2]), y: lerp(cam[0].y, cam[1].y, cam[2]), zoom: lerp(cam[0].zoom ?? 1, cam[1].zoom ?? 1, cam[2]) }
    : { x: anim.width / 2, y: anim.height / 2, zoom: 1 };
  const shake = shakeOffset(anim, t);
  camera.x += shake.dx;
  camera.y += shake.dy;
  // Animating on twos: poses hold for two 24 fps frames while the camera stays smooth.
  const tc = anim.onTwos ? Math.floor(t * 12 + 1e-9) / 12 : t;
  const cast = (anim.cast || []).map((member, index) => {
    const t = tc;
    const blink = member.blink === false ? 0 : blinkAmount(member.rigId, index, t);
    const seg = segment(member.keys || [], t);
    const talk = talkAt(anim, index, t);
    if (!seg) return { rigId: member.rigId, x: 0, y: 0, scale: 1, flip: false, parts: {}, blink, swaps: {}, talk };
    const [a, b, k] = seg;
    // Raw (uneased) progress decides discrete values like flip.
    const raw = a === b ? 0 : (t - a.t) / (b.t - a.t);
    return { rigId: member.rigId, ...blendPose(a.pose, b.pose, k, raw), blink, swaps: swapsAt(member.keys, t), talk };
  });
  return { camera, cast, fx: evaluateFx(anim, t), caption: captionAt(anim, t) };
}

export const frameCount = anim => Math.round(anim.duration * anim.fps);
export const frameTime = (i, fps) => i / fps;
