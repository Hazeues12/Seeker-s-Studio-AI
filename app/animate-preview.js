// Animate page: play, scrub, pose by dragging, timeline, camera and effects, undo, export.
import { createStage, setBackgrounds } from '../engine/renderer.js';
import { evaluate, frameCount, frameTime } from '../engine/timeline.js';
import { starterRig, starterShot, backgrounds } from '../engine/starter.js';
import { exportMp4 } from '../engine/export.js';
import { addCastMember, removeCastMember, setSwap, keyIndexAt, setPartRotation, setPosition, setKeyEase, deleteKey, applyCameraPreset, addFx, removeFx, removeVoiceLine } from '../engine/edit.js';
import { renderTimeline, FX_LABELS } from './timeline-view.js';
import { openStore, saveAnimation, loadAnimation, loadRigs } from '../engine/store.js';
import { rootPart } from '../engine/rig.js';
import { decodeImages } from '../engine/images.js';
import { initVoicePanel } from './voice-panel.js';

const $ = id => document.getElementById(id);
const fmt = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
const UNDO_LIMIT = 100;
const EASE_NAMES = { easeInOut: 'Smooth', linear: 'Linear', snap: 'Snap' };

export const studio = {
  stage: null, anim: starterShot, rigs: { [starterRig.id]: starterRig }, images: new Map(),
  frame: 0, playing: false, selection: null, undoStack: []
};
globalThis.seekerAnimate = studio;

function show(frame) {
  const { anim, stage } = studio;
  studio.frame = Math.max(0, Math.min(frameCount(anim), frame));
  const t = frameTime(studio.frame, anim.fps);
  stage.draw(evaluate(anim, t));
  $('scrub').value = String(studio.frame);
  $('time').textContent = fmt(t) + ' / ' + fmt(anim.duration);
  const playhead = document.querySelector('#timeline .playhead');
  if (playhead) playhead.style.left = 'calc(98px + (100% - 128px) * ' + (t / anim.duration) + ')';
}

// ---- selection panel and timeline ----
function selectedKey() {
  const sel = studio.selection;
  if (sel?.kind !== 'key') return null;
  const keys = sel.track === 'camera' ? studio.anim.camera : studio.anim.cast[sel.track.cast]?.keys;
  const index = keys ? keyIndexAt(keys, sel.t, studio.anim.fps) : -1;
  return index >= 0 ? { key: keys[index], keys, index } : null;
}

function refreshPanel() {
  const panel = $('selection'), sel = studio.selection;
  const key = selectedKey();
  const clip = sel?.kind === 'fx' ? (studio.anim.fx || []).find(c => c.id === sel.id) : null;
  const line = voice?.selectedLine() ?? null;
  voice?.showSelection(line);
  if (!key && !clip && !line) { studio.selection = null; panel.hidden = true; return; }
  panel.hidden = false;
  $('ease').hidden = !key;
  if (line) {
    renderSwapPickers(null);
    const speaker = studio.rigs[studio.anim.cast[line.castIndex]?.rigId]?.name ?? 'Voice';
    $('selection-label').textContent = 'Voice · ' + speaker + ' · ' + line.start.toFixed(2) + ' s';
    $('delete-selection').disabled = false;
  } else if (key) {
    const owner = sel.track === 'camera' ? 'Camera' : studio.rigs[studio.anim.cast[sel.track.cast].rigId]?.name;
    $('selection-label').textContent = owner + ' key · ' + key.key.t.toFixed(2) + ' s';
    $('ease').value = key.key.ease in EASE_NAMES ? key.key.ease : 'easeInOut';
    $('delete-selection').disabled = key.keys.length <= 1;
    renderSwapPickers(sel.track === 'camera' ? null : sel.track.cast, key.key);
  } else {
    renderSwapPickers(null);
    $('selection-label').textContent = FX_LABELS[clip.type] + ' · ' + clip.start.toFixed(2) + '–' + clip.end.toFixed(2) + ' s';
    $('delete-selection').disabled = false;
  }
}

// One picker per swap set of the selected key's character; "(automatic)" leaves the set to blink/lip sync.
function renderSwapPickers(castIndex, key) {
  const box = $('swap-pickers');
  box.replaceChildren();
  if (castIndex == null) return;
  const rig = studio.rigs[studio.anim.cast[castIndex]?.rigId];
  for (const set of rig?.swaps || []) {
    const select = document.createElement('select');
    select.dataset.swap = set.id;
    select.setAttribute('aria-label', set.label);
    for (const name of ['', ...Object.keys(set.options)]) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name || '(automatic)';
      select.append(option);
    }
    select.value = key.pose.swaps?.[set.id] ?? '';
    select.disabled = !!studio.exporting;
    select.addEventListener('change', () => {
      studio.edit(a => setSwap(a, castIndex, set.id, select.value || null, key.t));
    });
    const label = document.createElement('label');
    label.className = 'swap-picker';
    label.append(set.label + ' ', select);
    box.append(label);
  }
}

function renderCast() {
  const list = $('cast');
  list.replaceChildren();
  studio.anim.cast.forEach((member, index) => {
    const item = document.createElement('li');
    item.append(studio.rigs[member.rigId]?.name ?? member.rigId);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.removeCast = String(index);
    remove.textContent = 'Remove';
    remove.disabled = studio.anim.cast.length <= 1 || !!studio.exporting;
    remove.addEventListener('click', () => {
      studio.selection = null;
      studio.edit(a => removeCastMember(a, index));
    });
    item.append(' ', remove);
    list.append(item);
  });
  const select = $('add-cast'), chosen = select.value;
  select.replaceChildren(...Object.values(studio.rigs).filter(rig => !rig.standIn).map(rig => {
    const option = document.createElement('option');
    option.value = rig.id;
    option.textContent = rig.name ?? rig.id;
    return option;
  }));
  if (chosen && studio.rigs[chosen]) select.value = chosen;
}

// The stage is rebuilt only when the cast changes (adding, removing, undo of either).
let loadedCast = '';
function syncStage() {
  const cast = studio.anim.cast.map(member => member.rigId).join('|');
  if (cast === loadedCast) return;
  studio.stage.load(studio.anim, studio.rigs, studio.images);
  loadedCast = cast;
}

function refresh() {
  renderTimeline($('timeline'), studio.anim, {
    frame: studio.frame, selection: studio.selection, rigs: studio.rigs,
    voiceLabel: line => voice.label(line), voiceMissing: line => voice.missing(line),
    onSelect: selection => {
      studio.selection = selection;
      setPlaying(false);
      const key = selectedKey();
      if (key) studio.frame = Math.round(key.key.t * studio.anim.fps);
      refresh();
    }
  });
  refreshPanel();
  renderCast();
  voice.refresh();
  $('undo').disabled = !studio.undoStack.length;
  syncStage();
  show(studio.frame);
}

// ---- editing and undo ----
function pushUndo(anim) {
  studio.undoStack.push(anim);
  if (studio.undoStack.length > UNDO_LIMIT) studio.undoStack.shift();
}

function changed() {
  refresh();
  studio.onChange?.(studio.anim);
}

studio.edit = fn => {
  const next = fn(studio.anim);
  if (next === studio.anim) return;
  pushUndo(studio.anim);
  studio.anim = next;
  changed();
};

studio.undo = () => {
  if (!studio.undoStack.length) return;
  studio.anim = studio.undoStack.pop();
  changed();
};

// ---- dragging on the stage ----
let drag = null;
const degrees = rad => (rad * 180) / Math.PI;
const TAP_SLOP = 6; // screen pixels a finger may wobble before a tap becomes a drag

function onPointer(e) {
  if (studio.exporting) return;
  if (e.phase === 'down') {
    drag = null;
    if (e.partId == null) return;
    setPlaying(false);
    const t = frameTime(studio.frame, studio.anim.fps);
    const pose = evaluate(studio.anim, t).cast[e.castIndex];
    const pivot = studio.stage.pivotOnStage(e.castIndex, e.partId);
    drag = {
      ...e, t, base: studio.anim, moved: false, flip: pose.flip,
      root: rootPart(studio.rigs[studio.anim.cast[e.castIndex].rigId]).id,
      startRotation: pose.parts[e.partId] ?? 0, startPos: { x: pose.x, y: pose.y },
      startWorld: studio.stage.toWorld(e.x, e.y), pivot,
      lastAngle: Math.atan2(e.y - pivot.y, e.x - pivot.x), turned: 0
    };
    return;
  }
  if (!drag) return;
  if (e.phase === 'cancel') {
    // A system gesture took the touch: put the shot back as it was before this drag.
    if (drag.moved) { studio.anim = drag.base; studio.undoStack.pop(); }
    drag = null;
    show(studio.frame);
    return;
  }
  if (e.phase === 'move') {
    if (!drag.moved) {
      const toScreen = studio.stage.canvas.getBoundingClientRect().width / studio.anim.width;
      if (Math.hypot(e.x - drag.x, e.y - drag.y) * toScreen < TAP_SLOP) return;
      pushUndo(drag.base); drag.moved = true;
    }
    if (drag.partId === drag.root) {
      const w = studio.stage.toWorld(e.x, e.y);
      studio.anim = setPosition(drag.base, drag.castIndex, drag.startPos.x + w.x - drag.startWorld.x, drag.startPos.y + w.y - drag.startWorld.y, drag.t);
    } else {
      // Accumulate small angle steps so dragging past ±180° keeps turning smoothly.
      const angle = Math.atan2(e.y - drag.pivot.y, e.x - drag.pivot.x);
      let step = angle - drag.lastAngle;
      if (step > Math.PI) step -= 2 * Math.PI;
      if (step < -Math.PI) step += 2 * Math.PI;
      drag.turned += step;
      drag.lastAngle = angle;
      const turn = degrees(drag.turned) * (drag.flip ? -1 : 1);
      studio.anim = setPartRotation(drag.base, drag.castIndex, drag.partId, drag.startRotation + turn, drag.t);
    }
    show(studio.frame);
    return;
  }
  if (e.phase === 'up') {
    const moved = drag.moved;
    drag = null;
    if (moved) changed();
  }
}

// ---- playback ----
let startWall = 0, startFrame = 0, rafId = 0;
function tick(now) {
  rafId = 0;
  if (!studio.playing) return;
  const total = frameCount(studio.anim);
  let frame = startFrame + Math.floor(((now - startWall) / 1000) * studio.anim.fps);
  if (frame > total) { startWall = now; startFrame = 0; frame = 0; voice.play(0); } // loop, sound included
  show(frame);
  rafId = requestAnimationFrame(tick);
}

export function setPlaying(on) {
  if (studio.exporting) on = false; // the stage belongs to the exporter until it finishes
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } // never run two playback loops
  studio.playing = on;
  $('play').textContent = on ? '❚❚' : '▶';
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (on) {
    startWall = performance.now(); startFrame = studio.frame >= frameCount(studio.anim) ? 0 : studio.frame;
    voice.play(frameTime(startFrame, studio.anim.fps));
    rafId = requestAnimationFrame(tick);
  } else studio.player?.stop();
}
studio.show = show;
studio.setPlaying = setPlaying;
studio.refresh = refresh;

// ---- autosave (this browser only) ----
let db = null, saveTimer = 0, savedClipIds = [], savedDamaged = false;
let voice = null;
async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    await saveAnimation(db, studio.anim);
    document.body.dataset.saved = 'yes';
    $('save-status').textContent = 'Saved on this device.';
  } catch {
    $('save-status').textContent = "Couldn't save this change on this device.";
  }
}
function scheduleSave() {
  if (!db) return;
  document.body.dataset.saved = 'no';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
studio.onChange = scheduleSave;
// Leaving or hiding the page (reload, app switch on iPhone) saves a pending edit right away.
const flush = () => { if (saveTimer) saveNow(); };
addEventListener('pagehide', () => { flush(); voice?.stop(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

// A saved shot is only used if this version can draw every frame of it.
function canOpen(anim) {
  try {
    if (!anim.cast.every(member => studio.rigs[member.rigId])) return false;
    for (let i = 0; i <= frameCount(anim); i++) evaluate(anim, frameTime(i, anim.fps));
    return true;
  } catch { return false; }
}

const OPEN_TIMEOUT_MS = 2000; // some WebKit versions never answer indexedDB.open
async function loadSaved() {
  try {
    db = await Promise.race([openStore(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), OPEN_TIMEOUT_MS))]);
    for (const rig of await loadRigs(db)) studio.rigs[rig.id] = rig;
    const saved = await loadAnimation(db, starterShot.id);
    savedClipIds = Array.isArray(saved?.voice) ? saved.voice.map(line => line?.clipId).filter(Boolean) : [];
    savedDamaged = saved === false; // its recordings stay until the shot is replaced
    // A character deleted on the Characters page keeps its place in the shot as a stand-in, never losing the shot.
    const missing = saved ? [...new Set(saved.cast.map(member => member.rigId).filter(id => !studio.rigs[id]))] : [];
    for (const id of missing) studio.rigs[id] = { ...structuredClone(starterRig), id, name: 'Deleted character', standIn: true };
    if (saved && canOpen(saved)) {
      studio.anim = saved;
      if (missing.length) $('save-status').textContent = 'A character in this shot was deleted, so a stand-in is showing in their place.';
    } else if (saved !== null) $('save-status').textContent = "Your saved shot couldn't be opened, so the starter is showing. It stays saved until you change something.";
    // Only the pictures of characters in the shot; others decode when they are added.
    studio.images = await decodeImages(studio.anim.cast.map(member => studio.rigs[member.rigId]).filter(Boolean));
  } catch {
    db = null;
    $('save-status').textContent = 'Autosave is off in this browser.';
  }
}

// ---- export ----
const editControls = () => [...voice.controls(), $('play'), $('scrub'), $('undo'), $('reset'), $('ease'), $('delete-selection'), $('add-cast'), $('add-cast-button'), ...document.querySelectorAll('[data-camera], [data-fx], #timeline button, [data-remove-cast], [data-swap]')];
let downloadUrl = null;
async function runExport() {
  const button = $('export'), status = $('export-status'), link = $('download');
  const shownFrame = studio.frame;
  setPlaying(false);
  studio.exporting = true;
  let exportFinished;
  studio.exportDone = new Promise(resolve => { exportFinished = resolve; });
  voice.stopRecording(); // a recording that is still running is added after the export
  button.disabled = true;
  for (const control of editControls()) control.disabled = true;
  link.hidden = true;
  status.textContent = 'Rendering 0%…';
  try {
    const { audio, failed } = await voice.mix();
    let silent = failed;
    const blob = await exportMp4(studio.stage, studio.anim, { audio, onSilent: () => { silent = true; }, onProgress: p => { status.textContent = 'Rendering ' + p + '%…'; } });
    studio.lastExport = blob;
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(blob);
    link.href = downloadUrl;
    link.download = 'seeker-' + studio.anim.id + '.mp4';
    link.hidden = false;
    status.textContent = 'Done — ' + studio.anim.duration.toFixed(1) + ' s MP4 ready.' + (silent ? " This browser can't add the sound; the video is silent." : '');
  } catch (error) {
    status.textContent = error.message;
  } finally {
    studio.exporting = false;
    exportFinished();
    button.disabled = false;
    for (const control of editControls()) control.disabled = false;
    studio.frame = shownFrame;
    refresh();
  }
}

// ---- wiring ----
function wire() {
  $('scrub').addEventListener('input', () => { setPlaying(false); show(Number($('scrub').value)); });
  $('play').addEventListener('click', () => setPlaying(!studio.playing));
  $('export').addEventListener('click', runExport);
  $('undo').addEventListener('click', () => studio.undo());
  $('ease').addEventListener('change', () => {
    const sel = studio.selection, key = selectedKey();
    if (key) studio.edit(a => setKeyEase(a, sel.track, key.index, $('ease').value));
  });
  $('delete-selection').addEventListener('click', () => {
    const sel = studio.selection, key = selectedKey();
    if (!sel || (sel.kind === 'key' && !key)) return;
    studio.selection = null;
    studio.edit(a => (sel.kind === 'key' ? deleteKey(a, sel.track, key.index) : sel.kind === 'voice' ? removeVoiceLine(a, sel.id) : removeFx(a, sel.id)));
    refresh();
  });
  for (const button of document.querySelectorAll('[data-camera]')) {
    button.addEventListener('click', () => { setPlaying(false); studio.edit(a => applyCameraPreset(a, button.dataset.camera)); });
  }
  for (const button of document.querySelectorAll('[data-fx]')) {
    button.addEventListener('click', () => {
      setPlaying(false);
      studio.edit(a => addFx(a, button.dataset.fx, frameTime(studio.frame, a.fps)));
      const added = studio.anim.fx.at(-1);
      studio.selection = { kind: 'fx', id: added.id };
      refresh();
    });
  }
  $('add-cast-button').addEventListener('click', async () => {
    const rigId = $('add-cast').value;
    if (!studio.rigs[rigId]) return;
    setPlaying(false);
    if (db && rigId !== starterRig.id) {
      // Re-read: the character may have been changed or deleted on the Characters page since this page opened.
      const fresh = (await loadRigs(db).catch(() => null))?.find(rig => rig.id === rigId);
      if (!fresh) {
        delete studio.rigs[rigId];
        $('save-status').textContent = 'That character was deleted on the Characters page.';
        refresh();
        return;
      }
      if (!studio.anim.cast.some(member => member.rigId === rigId)) studio.rigs[rigId] = fresh;
    }
    await decodeImages([studio.rigs[rigId]], studio.images);
    studio.edit(a => addCastMember(a, rigId, frameTime(studio.frame, a.fps)));
  });
  $('reset').addEventListener('click', () => {
    if (!confirm('Reset this shot to the starter animation?')) return;
    setPlaying(false);
    studio.selection = null;
    studio.edit(() => structuredClone(starterShot));
  });
  studio.stage.onPointer(onPointer);
}

async function start() {
  voice = initVoicePanel(studio, { getDb: () => db, setPlaying });
  await loadSaved();
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear saved voices and shots
  if (db) await voice.load(db, savedClipIds, { prune: !savedDamaged });
  else document.body.dataset.pruned = 'yes';
  try {
    setBackgrounds(backgrounds);
    studio.stage = await createStage($('stage'), { width: studio.anim.width, height: studio.anim.height });
    syncStage();
  } catch (error) {
    console.warn('stage start failed:', error && (error.stack || error.message));
    $('stage-error').textContent = "This browser couldn't start the animation stage.";
    $('stage-error').hidden = false;
    document.body.dataset.stage = 'error';
    return;
  }
  $('scrub').max = String(frameCount(studio.anim));
  wire();
  voice.enable();
  $('export').disabled = false;
  refresh();
  show(0);
  document.body.dataset.stage = 'ready';
  document.dispatchEvent(new CustomEvent('stage-ready'));
}
addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); // back/forward cache: reload saved data
start();
