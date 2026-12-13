// Seeker Studio animation engine: voice lines. Pure, so the preview and the export agree on
// which mouth shape and which caption show at any time.

export const MAX_VOICE_SECONDS = 60;

// The line playing at t: it plays from start until its sound or the shot ends; the latest start wins.
function activeLine(anim, t, filter) {
  let best = null;
  for (const line of anim.voice || []) {
    if (!filter(line)) continue;
    const end = Math.min(line.start + line.duration, anim.duration);
    if (t < line.start || t >= end) continue;
    if (!best || line.start >= best.start) best = line;
  }
  return best;
}

// Mouth shape for cast member castIndex at time t, or null when they are not speaking.
export function talkAt(anim, castIndex, t) {
  const line = activeLine(anim, t, l => l.castIndex === castIndex);
  if (!line) return null;
  const local = t - line.start;
  let shape = null;
  for (const cue of line.cues || []) {
    if (cue.t > local + 1e-9) break;
    shape = cue.shape;
  }
  return shape ?? 'X';
}

export function captionAt(anim, t) {
  if (!anim.captions) return null;
  const line = activeLine(anim, t, l => !!l.text?.trim());
  return line ? line.text.trim() : null;
}
