// Timeline strip: one row per cast member, then Camera and Effects.
// Keys are ◆ buttons and effects are labelled bars; positions are set through CSSOM (CSP-safe).

export const FX_LABELS = {
  speedLines: 'Speed lines', impactFlash: 'Impact flash', eyeGlow: 'Eye glow', bgScroll: 'Background run', shake: 'Shake'
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

const sameTrack = (a, b) => (a === 'camera' ? b === 'camera' : b !== 'camera' && a?.cast === b?.cast);

export function renderTimeline(container, anim, { frame, selection, rigs, onSelect }) {
  const pct = t => (100 * t) / anim.duration + '%';
  container.replaceChildren();

  const keyRow = (label, trackId, track, keys) => {
    const row = el('div', 'track');
    row.dataset.track = trackId;
    row.append(el('span', 'track-label', label));
    const lane = el('div', 'lane');
    keys.forEach(key => {
      const button = el('button', 'key', '◆');
      button.type = 'button';
      button.dataset.time = String(Math.round(key.t * 1000) / 1000);
      button.setAttribute('aria-label', label + ' keyframe at ' + key.t.toFixed(2) + ' seconds');
      if (selection?.kind === 'key' && sameTrack(selection.track, track) && Math.abs(selection.t - key.t) < 1e-6) button.classList.add('selected');
      button.style.left = pct(key.t);
      button.addEventListener('click', () => onSelect({ kind: 'key', track, t: key.t }));
      lane.append(button);
    });
    row.append(lane);
    return row;
  };

  anim.cast.forEach((member, i) => container.append(keyRow(rigs[member.rigId]?.name ?? member.rigId, 'cast-' + i, { cast: i }, member.keys)));
  container.append(keyRow('Camera', 'camera', 'camera', anim.camera));

  const fxRow = el('div', 'track');
  fxRow.dataset.track = 'fx';
  fxRow.append(el('span', 'track-label', 'Effects'));
  const lane = el('div', 'lane');
  // Overlapping effects get their own sub-row so every clip stays tappable.
  const levelEnds = [];
  const levels = new Map();
  for (const clip of [...(anim.fx || [])].sort((a, b) => a.start - b.start)) {
    let level = levelEnds.findIndex(end => end <= clip.start + 1e-9);
    if (level < 0) { level = levelEnds.length; levelEnds.push(0); }
    levelEnds[level] = clip.end;
    levels.set(clip.id, level);
  }
  lane.style.height = Math.max(1, levelEnds.length) * 48 + 'px';
  for (const clip of anim.fx || []) {
    const button = el('button', 'clip', FX_LABELS[clip.type] ?? clip.type);
    button.type = 'button';
    button.dataset.fxId = clip.id;
    if (selection?.kind === 'fx' && selection.id === clip.id) button.classList.add('selected');
    button.style.left = pct(clip.start);
    button.style.width = (100 * (clip.end - clip.start)) / anim.duration + '%';
    button.style.top = 4 + levels.get(clip.id) * 48 + 'px';
    button.addEventListener('click', () => onSelect({ kind: 'fx', id: clip.id }));
    lane.append(button);
  }
  fxRow.append(lane);
  container.append(fxRow);

  const playhead = el('div', 'playhead');
  // Lanes start after the 76px label + 22px inset and end 22px + 8px padding before the right edge.
  playhead.style.left = 'calc(98px + (100% - 128px) * ' + (frame / anim.fps / anim.duration) + ')';
  container.append(playhead);
}
