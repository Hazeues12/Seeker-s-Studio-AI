// Characters page: build your own characters (layers, pivots, parents), saved on this device.
import { createStage } from '../engine/renderer.js';
import { evaluate } from '../engine/timeline.js';
import { starterRig, starterShot } from '../engine/starter.js';
import { partOrder, rootPart, validateRig } from '../engine/rig.js';
import { addPart, removePart, updatePart, movePart, movePivot, setParent, setEye, addSwapSet, addSwapOption, setSwapShape, removeSwapSet } from '../engine/rig-edit.js';
import { openStore, saveRig, loadRigs, deleteRig, loadAnimation } from '../engine/store.js';
import { initModelsPanel } from './models-panel.js';
import { decodeImages, shrinkImage, newImageId } from '../engine/images.js';

const $ = id => document.getElementById(id);
const UNDO_LIMIT = 100;
const TAP_SLOP = 6; // screen pixels a finger may wobble before a tap becomes a drag
const SIZE = 720;

export const page = {
  rigs: { [starterRig.id]: structuredClone(starterRig) }, rigId: starterRig.id,
  selected: null, set: null, mode: 'move', undoStack: [], stage: null, images: new Map(), preview: {}
};
Object.defineProperty(page, 'rig', { get: () => page.rigs[page.rigId] });
globalThis.seekerCharacters = page;

const label = part => part.name || part.id;
const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
const status = text => { $('save-status').textContent = text; };

// ---- preview ----
function previewAnim(rig) {
  return {
    id: 'rig-preview', duration: 1, fps: 24, width: SIZE, height: SIZE, fx: [],
    camera: [{ t: 0, ease: 'linear', x: SIZE / 2, y: SIZE / 2, zoom: 1 }],
    cast: [{ rigId: rig.id, blink: false, keys: [{ t: 0, ease: 'linear', pose: { x: SIZE / 2, y: SIZE * 0.78, scale: 1.6, flip: false, parts: {}, swaps: page.preview } }] }]
  };
}

function draw() {
  const anim = previewAnim(page.rig);
  page.stage.load(anim, page.rigs, page.images);
  page.stage.draw(evaluate(anim, 0));
  placePivotMarker();
}

function placePivotMarker() {
  const marker = $('pivot-marker');
  const p = page.selected && page.stage.pivotOnStage(0, page.selected);
  marker.hidden = !p;
  if (!p) return;
  marker.style.left = (100 * p.x) / SIZE + '%';
  marker.style.top = (100 * p.y) / SIZE + '%';
}

// ---- lists and panel ----
function renderCharacters() {
  const list = $('character-list');
  list.replaceChildren(...Object.values(page.rigs).map(rig => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.rig = rig.id;
    button.textContent = rig.name || 'Unnamed';
    button.setAttribute('aria-pressed', String(rig.id === page.rigId));
    button.addEventListener('click', () => choose(rig.id));
    return button;
  }));
  $('character-name').value = page.rig.name ?? '';
  $('delete-character').textContent = page.rigId === starterRig.id ? 'Restore original' : 'Delete';
}

function depth(rig, part) {
  let n = 0;
  for (let at = part; at.parent != null; at = rig.parts.find(p => p.id === at.parent)) n++;
  return n;
}

function renderLayers() {
  const rig = page.rig;
  $('layers').replaceChildren(...partOrder(rig).map(part => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.part = part.id;
    button.textContent = label(part);
    button.style.paddingLeft = 14 + 16 * depth(rig, part) + 'px';
    button.setAttribute('aria-pressed', String(part.id === page.selected));
    button.addEventListener('click', () => { page.selected = part.id; refresh(); });
    return button;
  }));
}

const descendants = (rig, id) => {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const p of rig.parts) if (p.parent != null && out.has(p.parent) && !out.has(p.id)) { out.add(p.id); grew = true; } }
  return out;
};

function renderPanel() {
  const rig = page.rig, part = rig.parts.find(p => p.id === page.selected);
  $('part-panel').hidden = !part;
  if (!part) return;
  $('part-name').value = label(part);
  const banned = descendants(rig, part.id);
  const options = [['', '(nothing — this is the main part)'], ...partOrder(rig).filter(p => !banned.has(p.id)).map(p => [p.id, label(p)])];
  $('part-parent').replaceChildren(...options.map(([value, text]) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; }));
  $('part-parent').value = part.parent ?? '';
  $('part-shape').value = part.shape.type;
  $('part-color').value = hex(part.shape.fill ?? 0x888888);
  $('part-color').disabled = part.shape.type === 'image';
  $('part-w').value = String(Math.round(part.shape.w));
  $('part-h').value = String(Math.round(part.shape.h));
  $('part-eye').checked = (rig.eyes || []).includes(part.id);
  $('delete-part').disabled = rig.parts.length <= 1;
}

// ---- pictures ----
const round2 = n => Math.round(n * 100) / 100;
// A picture shape scaled so its longer side matches the part's current longer side.
// Stored at about 4× the part's size (at least 256 px, at most 1024 px): enough for zoom and export, without
// keeping full phone photos in memory on an iPhone.
async function pictureShape(file, current) {
  const need = Math.max(256, Math.min(1024, Math.ceil(4 * Math.max(current.w, current.h))));
  const { blob, w, h } = await shrinkImage(file, need);
  const imageId = newImageId();
  page.images.set(imageId, await createImageBitmap(blob)); // kept for the whole visit, so undo can show it again
  const k = Math.max(current.w, current.h) / Math.max(w, h);
  return { type: 'image', image: blob, imageId, w: round2(w * k), h: round2(h * k) };
}

// `make(file)` builds the new shape; `apply(shape)` edits. If the character was switched while the picture
// was being prepared, the picture is dropped rather than put on another character's part with the same id.
function pickPicture(input, make, apply) {
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const rigId = page.rigId;
    try {
      const shape = await make(file);
      if (page.rigId !== rigId) { status("The picture wasn't added because you switched characters."); return; }
      apply(shape);
    } catch (error) { status(error.message); refresh(); }
  });
}

// ---- swap sets ----
const findSet = () => (page.rig.swaps || []).find(set => set.id === page.set) ?? null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function renderSwaps() {
  const rig = page.rig, set = findSet();
  if (!set) page.set = null;
  $('swap-sets').replaceChildren(...(rig.swaps || []).map(s => {
    const button = el('button', { type: 'button', textContent: s.label });
    button.dataset.set = s.id;
    button.setAttribute('aria-pressed', String(s.id === page.set));
    button.addEventListener('click', () => chooseSet(s.id));
    return button;
  }));
  $('swap-editor').hidden = !set;
  if (!set) return;
  if (!(page.preview[set.id] in set.options)) page.preview[set.id] = Object.keys(set.options)[0];
  const option = page.preview[set.id];
  $('swap-options').replaceChildren(...Object.keys(set.options).map(name => {
    const button = el('button', { type: 'button', textContent: name });
    button.dataset.option = name;
    button.setAttribute('aria-pressed', String(name === option));
    button.addEventListener('click', () => { page.preview[set.id] = name; refresh(); });
    return button;
  }));
  $('custom-option').hidden = set.kind !== 'custom';
  $('swap-parts').replaceChildren(...set.parts.map(partId => swapPartEditor(set, option, partId)));
}

function swapPartEditor(set, option, partId) {
  const part = page.rig.parts.find(p => p.id === partId);
  const shape = set.options[option]?.[partId] ?? part.shape;
  const edit = patch => page.edit(rig => setSwapShape(rig, set.id, option, partId, { ...shape, ...patch }));
  const look = el('select', {}, ...[['rect', 'Box'], ['ellipse', 'Oval'], ['image', 'Picture']].map(([value, text]) => el('option', { value, textContent: text })));
  look.dataset.swapShape = partId;
  look.value = shape.type;
  look.addEventListener('change', () => {
    if (look.value === 'image') { picture.click(); return; }
    edit(shape.type === 'image' ? { type: look.value, fill: 0x888888, image: undefined, imageId: undefined } : { type: look.value });
  });
  const colour = el('input', { type: 'color', value: hex(shape.fill ?? 0x888888), disabled: shape.type === 'image' });
  colour.dataset.swapColor = partId;
  colour.addEventListener('change', () => edit({ fill: parseInt(colour.value.slice(1), 16) }));
  const size = key => {
    const input = el('input', { type: 'number', min: 2, max: 2000, value: String(Math.round(shape[key])) });
    input.dataset['swap' + key.toUpperCase()] = partId;
    input.setAttribute('inputmode', 'numeric');
    input.addEventListener('change', () => {
      const value = Math.min(2000, Math.max(2, Number(input.value) || 2));
      if (value !== shape[key]) edit({ [key]: value });
    });
    return input;
  };
  const picture = el('input', { type: 'file', accept: 'image/*' });
  picture.dataset.swapImage = partId;
  pickPicture(picture, file => pictureShape(file, shape), next => page.edit(rig => setSwapShape(rig, set.id, option, partId, next)));
  return el('div', { className: 'swap-part' },
    el('h3', { textContent: label(part) + ' — ' + option }),
    el('label', { className: 'field' }, 'Look ', look),
    el('label', { className: 'field' }, 'Colour ', colour),
    el('div', { className: 'row' }, el('label', { className: 'field small' }, 'Width ', size('w')), el('label', { className: 'field small' }, 'Height ', size('h'))),
    el('label', { className: 'field' }, 'Picture ', picture));
}

function chooseSet(setId) {
  page.set = setId;
  const set = findSet();
  if (set && !(page.preview[setId] in set.options)) page.preview[setId] = Object.keys(set.options)[0];
  refresh();
}

function addSet(kind, label, parts) {
  if (!parts.length) { status('Pick a part in Layers first.'); return; }
  let added = null;
  page.edit(rig => { const [next, id] = addSwapSet(rig, kind, { label, parts }); added = id; return next; });
  if (added) chooseSet(added);
}

function refresh() {
  if (page.selected && !page.rig.parts.some(p => p.id === page.selected)) page.selected = null;
  renderCharacters();
  renderLayers();
  renderPanel();
  renderSwaps();
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === page.mode));
  $('undo').disabled = !page.undoStack.length;
  draw();
}

// ---- editing, undo, autosave ----
function pushUndo(rig) {
  page.undoStack.push(rig);
  if (page.undoStack.length > UNDO_LIMIT) page.undoStack.shift();
}

function changed() {
  refresh();
  scheduleSave();
}

page.edit = fn => {
  let next;
  try { next = fn(page.rig); validateRig(next); } catch (error) { status(error.message); return; }
  if (next === page.rig) return;
  pushUndo(page.rig);
  page.rigs[page.rigId] = next;
  changed();
};

page.undo = () => {
  if (!page.undoStack.length) return;
  page.rigs[page.rigId] = page.undoStack.pop();
  changed();
};

let db = null, saveTimer = 0;
async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    await saveRig(db, page.rig);
    document.body.dataset.saved = 'yes';
    status('Saved on this device.');
  } catch {
    status("Couldn't save this change on this device.");
  }
}
function scheduleSave() {
  if (!db) return;
  document.body.dataset.saved = 'no';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
const flush = () => { if (saveTimer) saveNow(); };
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

function choose(rigId) {
  flush();
  page.rigId = rigId;
  page.selected = null;
  page.undoStack = [];
  page.preview = {};
  page.set = null;
  refresh();
  decodeImages([page.rig], page.images).then(() => { if (page.rigId === rigId) draw(); });
}

// ---- characters ----
function newRigId() { return 'rig-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

function addCharacter(rig) {
  page.rigs[rig.id] = rig;
  choose(rig.id);
  scheduleSave();
}

async function deleteCharacter() {
  const rig = page.rig;
  if (rig.id === starterRig.id) {
    if (!confirm('Put Seeker back the way it came?')) return;
    clearTimeout(saveTimer); // a pending save would write the edited Seeker back after the delete
    saveTimer = 0;
    if (db) await deleteRig(db, rig.id).catch(() => {});
    page.rigs[rig.id] = structuredClone(starterRig);
    choose(rig.id);
    return;
  }
  const shot = db ? await loadAnimation(db, starterShot.id).catch(() => null) : null;
  if (shot && shot.cast.some(member => member.rigId === rig.id)) {
    status((rig.name || 'This character') + ' is in your shot. Remove them from the shot in Animate first.');
    return;
  }
  if (!confirm('Delete ' + (rig.name || 'this character') + "? This can't be undone.")) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (db) await deleteRig(db, rig.id).catch(() => {});
  delete page.rigs[rig.id];
  choose(starterRig.id);
  status('Deleted.');
}

// ---- dragging on the preview ----
let drag = null;
function onPointer(e) {
  if (e.phase === 'down') {
    drag = null;
    if (e.partId == null) return;
    page.selected = e.partId;
    const part = page.rig.parts.find(p => p.id === e.partId);
    drag = { partId: e.partId, base: page.rig, moved: false, x: e.x, y: e.y, angle: part.rest.rotation ?? 0,
      start: page.stage.toPartSpace(0, e.partId, e.x, e.y, { parent: true }) };
    refresh();
    return;
  }
  if (!drag) return;
  if (e.phase === 'cancel') {
    if (drag.moved) { page.rigs[page.rigId] = drag.base; page.undoStack.pop(); }
    drag = null;
    refresh();
    return;
  }
  if (e.phase === 'move') {
    if (!drag.moved) {
      const toScreen = page.stage.canvas.getBoundingClientRect().width / SIZE;
      if (Math.hypot(e.x - drag.x, e.y - drag.y) * toScreen < TAP_SLOP) return;
      pushUndo(drag.base);
      drag.moved = true;
    }
    // Measured in the parent's space, which neither kind of drag changes.
    const at = page.stage.toPartSpace(0, drag.partId, e.x, e.y, { parent: true });
    const dx = at.x - drag.start.x, dy = at.y - drag.start.y;
    if (page.mode === 'move') page.rigs[page.rigId] = movePart(drag.base, drag.partId, dx, dy);
    else {
      // The pivot lives in the part's own (rotated) space; dragging it puts the turning point under the finger.
      const r = (-drag.angle * Math.PI) / 180;
      page.rigs[page.rigId] = movePivot(drag.base, drag.partId, dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r));
    }
    draw();
    return;
  }
  if (e.phase === 'up') {
    const moved = drag.moved;
    drag = null;
    if (moved) changed();
  }
}

// ---- wiring ----
function wire() {
  $('new-character').addEventListener('click', () => {
    addCharacter({ ...structuredClone(starterRig), id: newRigId(), name: 'New character', swaps: [] });
  });
  $('duplicate-character').addEventListener('click', () => {
    addCharacter({ ...structuredClone(page.rig), id: newRigId(), name: (page.rig.name || 'Character') + ' copy' });
  });
  $('delete-character').addEventListener('click', deleteCharacter);
  $('character-name').addEventListener('change', () => {
    const name = $('character-name').value.trim();
    if (name) page.edit(rig => ({ ...structuredClone(rig), name }));
  });
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.addEventListener('click', () => { page.mode = button.dataset.mode; refresh(); });
  }
  $('undo').addEventListener('click', () => page.undo());
  $('add-part').addEventListener('click', () => {
    const parent = page.selected ?? rootPart(page.rig).id;
    let added = null;
    page.edit(rig => { const [next, id] = addPart(rig, { parent, name: 'New part', shape: { type: 'rect', w: 40, h: 40, fill: 0x9aa0c3 } }); added = id; return next; });
    if (added) { page.selected = added; refresh(); }
  });
  const onPart = (fn) => () => { if (page.selected) page.edit(rig => fn(rig, page.selected)); };
  $('part-name').addEventListener('change', onPart((rig, id) => updatePart(rig, id, { name: $('part-name').value.trim() || id })));
  $('part-parent').addEventListener('change', onPart((rig, id) => setParent(rig, id, $('part-parent').value || null)));
  $('part-shape').addEventListener('change', onPart((rig, id) => {
    const type = $('part-shape').value, shape = rig.parts.find(p => p.id === id).shape;
    if (type === 'image') { $('part-image').click(); return rig; } // the picture input finishes the change
    return updatePart(rig, id, { shape: shape.type === 'image' ? { type, fill: 0x888888, image: undefined, imageId: undefined } : { type } });
  }));
  $('part-color').addEventListener('change', onPart((rig, id) => updatePart(rig, id, { shape: { fill: parseInt($('part-color').value.slice(1), 16) } })));
  const size = key => onPart((rig, id) => {
    const value = Math.min(2000, Math.max(2, Number($(key === 'w' ? 'part-w' : 'part-h').value) || 2));
    if (rig.parts.find(p => p.id === id).shape[key] === value) return rig;
    return updatePart(rig, id, { shape: { [key]: value } });
  });
  $('part-w').addEventListener('change', size('w'));
  $('part-h').addEventListener('change', size('h'));
  $('part-back').addEventListener('click', onPart((rig, id) => updatePart(rig, id, { z: (rig.parts.find(p => p.id === id).z ?? 0) - 1 })));
  $('part-forward').addEventListener('click', onPart((rig, id) => updatePart(rig, id, { z: (rig.parts.find(p => p.id === id).z ?? 0) + 1 })));
  $('part-eye').addEventListener('change', onPart((rig, id) => setEye(rig, id, $('part-eye').checked)));
  $('delete-part').addEventListener('click', onPart((rig, id) => removePart(rig, id)));
  let pictureFor = null;
  $('part-image').addEventListener('click', () => { pictureFor = page.selected; });
  pickPicture($('part-image'),
    file => { pictureFor = pictureFor ?? page.selected; return pictureShape(file, page.rig.parts.find(p => p.id === pictureFor).shape); },
    next => { const id = pictureFor; pictureFor = null; if (id) page.edit(rig => updatePart(rig, id, { shape: next })); });
  const selectedParts = () => (page.selected ? [page.selected] : []);
  $('add-mouth').addEventListener('click', () => addSet('mouth', 'Mouth', selectedParts()));
  $('add-eyes').addEventListener('click', () => addSet('eyes', 'Eyes', page.rig.eyes?.length ? [...page.rig.eyes] : selectedParts()));
  $('add-expression').addEventListener('click', () => {
    const n = (page.rig.swaps || []).filter(s => s.kind === 'custom').length;
    addSet('custom', n ? 'Expression ' + (n + 1) : 'Expression', selectedParts());
  });
  $('add-option').addEventListener('click', () => {
    const set = findSet(), name = $('option-name').value.trim();
    if (!set || !name) return;
    const before = page.rig;
    page.edit(rig => addSwapOption(rig, set.id, name));
    if (page.rig !== before) { $('option-name').value = ''; page.preview[set.id] = name; refresh(); }
  });
  $('remove-set').addEventListener('click', () => { const set = findSet(); if (set) page.edit(rig => removeSwapSet(rig, set.id)); });
  page.stage.onPointer(onPointer);
}

const OPEN_TIMEOUT_MS = 2000; // some WebKit versions never answer indexedDB.open
async function loadSaved() {
  try {
    db = await Promise.race([openStore(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), OPEN_TIMEOUT_MS))]);
    for (const rig of await loadRigs(db)) page.rigs[rig.id] = rig;
    page.images = await decodeImages([page.rig]); // only the open character; others decode when opened
  } catch {
    db = null;
    status('Saving is off in this browser, so new characters will not be kept.');
  }
}

async function start() {
  await loadSaved();
  try {
    page.stage = await createStage($('rig-stage'), { width: SIZE, height: SIZE });
    draw();
  } catch (error) {
    console.warn('stage start failed:', error && (error.stack || error.message));
    $('stage-error').textContent = "This browser couldn't start the character preview.";
    $('stage-error').hidden = false;
    document.body.dataset.stage = 'error';
    return;
  }
  wire();
  refresh();
  await initModelsPanel({ getDb: () => db });
  document.body.dataset.stage = 'ready';
}
addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); // back/forward cache: reload saved data
start();
