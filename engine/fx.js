// Seeker Studio animation engine: anime effects and automatic blinking.
// Pure and deterministic like the timeline, so preview and export match.

export const FX_TYPES = {
  speedLines: { params: { angle: 0, count: 28, color: 0xffffff }, length: 1 },
  impactFlash: { params: { color: 0xffffff }, length: 0.3 },
  eyeGlow: { params: { color: 0xb48cff }, length: 1.5 },
  bgScroll: { params: { speed: 600 }, length: Infinity }, // whole shot
  shake: { params: { amplitude: 14 }, length: 0.4 }
};

const BLINK_PERIOD = 3.4, BLINK_CLOSED = 0.15;

const ramp = (t, start, end, edge) => Math.min(1, (t - start) / edge, (end - t) / edge);
const active = (clip, t) => t >= clip.start && t < clip.end;

export function evaluateFx(anim, t) {
  const state = { speedLines: null, flash: 0, flashColor: 0xffffff, eyeGlow: 0, eyeGlowColor: FX_TYPES.eyeGlow.params.color, bgOffset: 0 };
  for (const clip of anim.fx || []) {
    const p = { ...FX_TYPES[clip.type]?.params, ...clip.params };
    if (clip.type === 'bgScroll') {
      state.bgOffset += p.speed * Math.min(Math.max(t - clip.start, 0), clip.end - clip.start);
      continue;
    }
    if (!active(clip, t)) continue;
    const u = (t - clip.start) / (clip.end - clip.start);
    if (clip.type === 'impactFlash' && 1 - u >= state.flash) { state.flash = 1 - u; state.flashColor = p.color; }
    if (clip.type === 'eyeGlow') {
      const a = ramp(t, clip.start, clip.end, 0.2);
      if (a >= state.eyeGlow) { state.eyeGlow = a; state.eyeGlowColor = p.color; }
    }
    if (clip.type === 'speedLines') {
      const alpha = ramp(t, clip.start, clip.end, 0.1);
      if (!state.speedLines || alpha > state.speedLines.alpha) {
        state.speedLines = { angle: p.angle, count: p.count, color: p.color, alpha, phase: t - clip.start };
      }
    }
  }
  return state;
}

export function shakeOffset(anim, t) {
  let dx = 0, dy = 0;
  for (const clip of anim.fx || []) {
    if (clip.type !== 'shake' || !active(clip, t)) continue;
    const a = ({ ...FX_TYPES.shake.params, ...clip.params }).amplitude * (1 - (t - clip.start) / (clip.end - clip.start));
    dx += a * (Math.sin(71 * t) + Math.sin(113 * t + 1.3)) / 2;
    dy += a * (Math.sin(89 * t + 0.7) + Math.sin(127 * t)) / 2;
  }
  return { dx, dy };
}

const hash = id => [...String(id)].reduce((sum, ch) => sum + ch.charCodeAt(0) * 0.37, 0);

export function blinkAmount(rigId, castIndex, t) {
  const phase = (hash(rigId) + 0.9 * castIndex) % BLINK_PERIOD;
  const local = (((t - phase) % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD;
  if (local >= BLINK_CLOSED) return 0;
  return 1 - Math.abs(local - BLINK_CLOSED / 2) / (BLINK_CLOSED / 2);
}
