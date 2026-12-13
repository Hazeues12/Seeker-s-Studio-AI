// Seeker Studio: the 2D layer drawn over the 3D stage — anime effects and the burned-in caption.
// Painted on an ordinary 2D canvas so it looks the same as on the 2D stage.

const hex = (color, alpha) => `rgba(${color >> 16 & 255},${color >> 8 & 255},${color & 255},${alpha})`;

// The part of a frame the overlay depends on; the overlay is repainted only when this changes.
export function overlayKey(state) {
  const fx = state.fx || {};
  return JSON.stringify([fx.speedLines, fx.flash || 0, fx.flashColor, fx.eyeGlow || 0, fx.eyeGlowColor, state.caption || '']);
}

function speedLines(ctx, lines, width, height) {
  const cx = width / 2, cy = height / 2, outer = Math.hypot(width, height) / 2 + 40;
  const rot = (lines.angle || 0) * Math.PI / 180;
  ctx.fillStyle = hex(lines.color ?? 0xffffff, 0.85 * lines.alpha);
  for (let i = 0; i < lines.count; i++) {
    const seed = Math.sin(i * 12.9898) * 43758.5453;
    const jitter = (seed - Math.floor(seed)) - 0.5;
    const a = rot + (2 * Math.PI * (i + jitter * 0.6)) / lines.count;
    const inner = outer * (0.42 + 0.12 * Math.sin(lines.phase * 23 + i * 1.7));
    const spread = 0.012 + 0.008 * Math.abs(jitter);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a - spread) * outer, cy + Math.sin(a - spread) * outer);
    ctx.lineTo(cx + Math.cos(a + spread) * outer, cy + Math.sin(a + spread) * outer);
    ctx.fill();
  }
}

// Word-wraps the caption to 80% of the width, bottom line resting at 94% of the height.
function caption(ctx, text, width, height) {
  const size = Math.round(height * 0.045);
  ctx.font = `700 ${size}px system-ui, -apple-system, sans-serif`;
  const lines = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last != null && ctx.measureText(last + ' ' + word).width <= width * 0.8) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2 * Math.max(3, Math.round(height * 0.007));
  ctx.strokeStyle = '#10121f';
  ctx.fillStyle = '#ffffff';
  lines.forEach((line, i) => {
    const y = height * 0.94 - (lines.length - 1 - i) * size * 1.2;
    ctx.strokeText(line, width / 2, y);
    ctx.fillText(line, width / 2, y);
  });
}

// Returns true when anything was painted.
export function drawOverlay(ctx, state, width, height) {
  ctx.clearRect(0, 0, width, height);
  const fx = state.fx || {};
  let painted = false;
  if (fx.eyeGlow > 0) {
    const g = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, Math.hypot(width, height) / 2);
    g.addColorStop(0, hex(fx.eyeGlowColor ?? 0xb48cff, 0));
    g.addColorStop(1, hex(fx.eyeGlowColor ?? 0xb48cff, 0.55 * fx.eyeGlow));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    painted = true;
  }
  if (fx.speedLines?.alpha > 0) { speedLines(ctx, fx.speedLines, width, height); painted = true; }
  if (fx.flash > 0) { ctx.fillStyle = hex(fx.flashColor ?? 0xffffff, 0.85 * fx.flash); ctx.fillRect(0, 0, width, height); painted = true; }
  if (state.caption) { caption(ctx, String(state.caption), width, height); painted = true; }
  return painted;
}
