// Timeline strip: one row per cast member, Voice, then Camera and Effects.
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

export function renderTimeline(container, anim, { frame, selection, rigs, onSelect, voiceLabel = line => line.text || 'Voice', voiceMissing = () => false }) {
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

  // A row of clip bars; overlapping clips get their own sub-row so every clip stays tappable.
  const clipRow = (label, trackId, clips, make) => {
    const row = el('div', 'track');
    row.dataset.track = trackId;
    row.append(el('span', 'track-label', label));
    const lane = el('div', 'lane');
    const levelEnds = [];
    const levels = new Map();
    for (const clip of [...clips].sort((a, b) => a.start - b.start)) {
      let level = levelEnds.findIndex(end => end <= clip.start + 1e-9);
      if (level < 0) { level = levelEnds.length; levelEnds.push(0); }
      levelEnds[level] = clip.end;
      levels.set(clip.id, level);
    }
    lane.style.height = Math.max(1, levelEnds.length) * 48 + 'px';
    for (const clip of clips) {
      const button = make(clip);
      button.type = 'button';
      button.style.left = pct(clip.start);
      button.style.width = (100 * (clip.end - clip.start)) / anim.duration + '%';
      button.style.top = 4 + levels.get(clip.id) * 48 + 'px';
      lane.append(button);
    }
    row.append(lane);
    return row;
  };

  anim.cast.forEach((member, i) => container.append(keyRow(rigs[member.rigId]?.name ?? member.rigId, 'cast-' + i, { cast: i }, member.keys)));
  const lines = (anim.voice || []).map(line => ({ id: line.id, start: line.start, end: Math.min(line.start + line.duration, anim.duration), line }));
  container.append(clipRow('Voice', 'voice', lines, ({ id, line }) => {
    const button = el('button', 'clip voice', voiceLabel(line));
    button.dataset.voiceId = id;
    if (voiceMissing(line)) button.classList.add('missing');
    if (selection?.kind === 'voice' && selection.id === id) button.classList.add('selected');
    button.addEventListener('click', () => onSelect({ kind: 'voice', id }));
    return button;
  }));
  container.append(keyRow('Camera', 'camera', 'camera', anim.camera));
  container.append(clipRow('Effects', 'fx', anim.fx || [], clip => {
    const button = el('button', 'clip', FX_LABELS[clip.type] ?? clip.type);
    button.dataset.fxId = clip.id;
    if (selection?.kind === 'fx' && selection.id === clip.id) button.classList.add('selected');
    button.addEventListener('click', () => onSelect({ kind: 'fx', id: clip.id }));
    return button;
  }));

  const playhead = el('div', 'playhead');
  // Lanes start after the 76px label + 22px inset and end 22px + 8px padding before the right edge.
  playhead.style.left = 'calc(98px + (100% - 128px) * ' + (frame / anim.fps / anim.duration) + ')';
  container.append(playhead);
}
