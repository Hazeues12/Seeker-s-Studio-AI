// Seeker Studio animation engine: pure rig editing (the Characters page).
// Every function returns a NEW rig and never mutates its input. Part ids never change; only names do.
import { MOUTH_SHAPES, EYE_STATES } from './rig.js';

const clone = value => structuredClone(value);
const rad = deg => (deg * Math.PI) / 180;
const rotate = (x, y, deg) => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return { x: x * c - y * s, y: x * s + y * c }; };
const find = (rig, id) => {
  const part = rig.parts.find(p => p.id === id);
  if (!part) throw new Error('Unknown part: ' + id);
  return part;
};

// The part node's origin (its pivot point) and total rotation in character space, at rest pose.
function frame(rig, id) {
  if (id == null) return { x: 0, y: 0, angle: 0 };
  const part = find(rig, id);
  const parent = frame(rig, part.parent);
  const offset = rotate(part.rest.x, part.rest.y, parent.angle);
  return { x: parent.x + offset.x, y: parent.y + offset.y, angle: parent.angle + (part.rest.rotation ?? 0) };
}

// A point given in the part's shape coordinates, in character space at rest pose.
export function worldPoint(rig, partId, x, y) {
  const part = find(rig, partId), f = frame(rig, partId);
  const p = rotate(x - part.pivot.x, y - part.pivot.y, f.angle);
  return { x: f.x + p.x, y: f.y + p.y };
}

const descendsFrom = (rig, id, ancestor) => {
  for (let at = id; at != null; at = find(rig, at).parent) if (at === ancestor) return true;
  return false;
};

const nextNumber = (ids, prefix) => Math.max(0, ...ids.map(id => (String(id).startsWith(prefix) ? Number(String(id).slice(prefix.length)) || 0 : 0))) + 1;

// Ids of deleted parts and sets are never reused (a saved shot may still have keys for them),
// so each rig remembers the highest number it has handed out.
export function addPart(rig, { parent = null, name, shape }) {
  const next = clone(rig);
  const number = Math.max(nextNumber(next.parts.map(p => p.id), 'part-'), (next.lastPartNumber ?? 0) + 1);
  next.lastPartNumber = number;
  const id = 'part-' + number;
  const siblings = next.parts.filter(p => (p.parent ?? null) === parent);
  const z = siblings.length ? Math.max(...siblings.map(p => p.z ?? 0)) + 1 : 0;
  next.parts.push({ id, name, parent, z, shape: clone(shape), pivot: { x: shape.w / 2, y: 0 }, rest: { x: 0, y: 0, rotation: 0 } });
  return [next, id];
}

export function updatePart(rig, partId, patch) {
  const next = clone(rig), part = find(next, partId);
  if ('name' in patch) part.name = patch.name;
  if ('z' in patch) part.z = patch.z;
  if (patch.shape) part.shape = { ...part.shape, ...clone(patch.shape) };
  return next;
}

export function movePart(rig, partId, dx, dy) {
  const next = clone(rig), part = find(next, partId);
  part.rest.x += dx;
  part.rest.y += dy;
  return next;
}

export function movePivot(rig, partId, dx, dy) {
  const next = clone(rig), part = find(next, partId);
  part.pivot = { x: part.pivot.x + dx, y: part.pivot.y + dy };
  const d = rotate(dx, dy, part.rest.rotation ?? 0);
  part.rest.x += d.x;
  part.rest.y += d.y;
  for (const child of next.parts) if (child.parent === partId) { child.rest.x -= dx; child.rest.y -= dy; }
  return next;
}

// Re-attach in place: the part keeps its on-screen position and angle at rest pose.
function reattach(rig, part, parentId) {
  const own = frame(rig, part.id), parent = frame(rig, parentId);
  const local = rotate(own.x - parent.x, own.y - parent.y, -parent.angle);
  part.rest = { x: local.x, y: local.y, rotation: own.angle - parent.angle };
  part.parent = parentId;
}

export function setParent(rig, partId, parentId) {
  if (parentId != null && descendsFrom(rig, parentId, partId)) throw new Error("A part can't be attached to its own child.");
  const next = clone(rig);
  reattach(next, find(next, partId), parentId ?? null);
  return next;
}

export function removePart(rig, partId) {
  if (rig.parts.length <= 1) throw new Error('A character needs at least one part.');
  const next = clone(rig), gone = find(next, partId);
  for (const child of next.parts.filter(p => p.parent === partId)) reattach(next, child, gone.parent ?? null);
  next.parts = next.parts.filter(p => p.id !== partId);
  if (next.eyes) next.eyes = next.eyes.filter(id => id !== partId);
  for (const set of next.swaps || []) {
    set.parts = set.parts.filter(id => id !== partId);
    for (const shapes of Object.values(set.options)) delete shapes[partId];
  }
  return next;
}

export function setEye(rig, partId, on) {
  const next = clone(rig);
  const eyes = (next.eyes || []).filter(id => id !== partId);
  next.eyes = on ? [...eyes, partId] : eyes;
  return next;
}

const baseShapes = (rig, parts) => Object.fromEntries(parts.map(id => [id, clone(find(rig, id).shape)]));

export function addSwapSet(rig, kind, { label, parts }) {
  const next = clone(rig);
  next.swaps = next.swaps || [];
  if (kind === 'mouth' || kind === 'eyes') {
    if (next.swaps.some(s => s.kind === kind)) throw new Error('This character already has ' + (kind === 'mouth' ? 'mouth shapes.' : 'eye states.'));
  } else if (kind !== 'custom') throw new Error('Unknown swap set kind: ' + kind);
  const names = kind === 'mouth' ? MOUTH_SHAPES : kind === 'eyes' ? EYE_STATES : ['neutral'];
  let id = kind;
  if (kind === 'custom') {
    const number = Math.max(nextNumber(next.swaps.map(s => s.id), 'swap-'), (next.lastSwapNumber ?? 0) + 1);
    next.lastSwapNumber = number;
    id = 'swap-' + number;
  }
  // New eye states start half-shut and shut, so the character keeps blinking until they are redrawn.
  const squash = { half: 0.5, closed: 0.1 };
  const seeded = name => {
    const shapes = baseShapes(next, parts);
    if (kind === 'eyes' && squash[name]) for (const shape of Object.values(shapes)) shape.h *= squash[name];
    return shapes;
  };
  next.swaps.push({ id, label, kind, parts: [...parts], options: Object.fromEntries(names.map(n => [n, seeded(n)])) });
  return [next, id];
}

const findSet = (rig, setId) => {
  const set = (rig.swaps || []).find(s => s.id === setId);
  if (!set) throw new Error('Unknown swap set: ' + setId);
  return set;
};

export function addSwapOption(rig, setId, name) {
  const next = clone(rig), set = findSet(next, setId);
  if (set.kind !== 'custom') throw new Error('Only custom swap sets take new options.');
  if (name in set.options) throw new Error('This set already has ' + name + '.');
  set.options[name] = baseShapes(next, set.parts);
  return next;
}

export function setSwapShape(rig, setId, option, partId, shape) {
  const next = clone(rig), set = findSet(next, setId);
  if (!(option in set.options)) throw new Error('Unknown option: ' + option);
  set.options[option][partId] = clone(shape);
  return next;
}

export function removeSwapSet(rig, setId) {
  const next = clone(rig);
  next.swaps = (next.swaps || []).filter(s => s.id !== setId);
  return next;
}
