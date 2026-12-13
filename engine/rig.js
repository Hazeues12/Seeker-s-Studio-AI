// Seeker Studio animation engine: character rig model.
// A rig is a tree of rigid parts. Each part rotates around its pivot; a child's
// rest position is measured from its parent's pivot.

const SHAPES = new Set(['rect', 'ellipse', 'image']);
export const MOUTH_SHAPES = ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']; // Rhubarb's mouth shapes
export const EYE_STATES = ['open', 'half', 'closed'];

const shapeOk = shape => SHAPES.has(shape?.type) &&
  (shape.type !== 'image' || (shape.w > 0 && shape.h > 0 && typeof shape.imageId === 'string' && !!shape.imageId && typeof Blob !== 'undefined' && shape.image instanceof Blob));

export const rootPart = rig => rig.parts.find(part => part.parent == null);

export function validateRig(rig) {
  const parts = rig?.parts;
  if (!Array.isArray(parts) || !parts.length) throw new Error('Rig ' + (rig?.id ?? '?') + ' has no parts.');
  const byId = new Map();
  for (const part of parts) {
    if (!part?.id) throw new Error('A part in rig ' + rig.id + ' has no id.');
    if (byId.has(part.id)) throw new Error('Duplicate part id: ' + part.id);
    if (!shapeOk(part.shape)) throw new Error('Part ' + part.id + ' has an unsupported shape.');
    byId.set(part.id, part);
  }
  for (const part of parts) {
    if (part.parent != null && !byId.has(part.parent)) throw new Error('Part ' + part.id + ' has an unknown parent: ' + part.parent);
  }
  for (const part of parts) {
    const seen = new Set();
    for (let at = part; at; at = at.parent == null ? null : byId.get(at.parent)) {
      if (seen.has(at.id)) throw new Error('Rig ' + rig.id + ' has a parent cycle at part ' + part.id + '.');
      seen.add(at.id);
    }
  }
  for (const set of rig.swaps || []) validateSwapSet(rig, set, byId);
  return rig;
}

function validateSwapSet(rig, set, byId) {
  if (!set?.id || !Array.isArray(set.parts) || !set.options || typeof set.options !== 'object') throw new Error('Rig ' + rig.id + ' has a broken swap set.');
  const allowed = set.kind === 'mouth' ? MOUTH_SHAPES : set.kind === 'eyes' ? EYE_STATES : null;
  if (!allowed && set.kind !== 'custom') throw new Error('Swap set ' + set.id + ' has an unknown kind.');
  for (const id of set.parts) if (!byId.has(id)) throw new Error('Swap set ' + set.id + ' names an unknown part: ' + id);
  for (const [name, shapes] of Object.entries(set.options)) {
    if (allowed && !allowed.includes(name)) throw new Error(name + ' is not a ' + (set.kind === 'mouth' ? 'mouth shape' : 'eye state') + ' (swap set ' + set.id + ').');
    for (const [id, shape] of Object.entries(shapes || {})) {
      if (!byId.has(id)) throw new Error('Swap set ' + set.id + ' names an unknown part: ' + id);
      if (!shapeOk(shape)) throw new Error('Swap set ' + set.id + ' option ' + name + ' has an unsupported shape.');
    }
  }
}

export function partOrder(rig) {
  const children = new Map();
  const roots = [];
  rig.parts.forEach((part, index) => {
    const list = part.parent == null ? roots : (children.get(part.parent) ?? children.set(part.parent, []).get(part.parent));
    list.push({ part, index });
  });
  const sort = list => list.sort((a, b) => (a.part.z ?? 0) - (b.part.z ?? 0) || a.index - b.index);
  const out = [];
  const visit = list => { for (const { part } of sort(list)) { out.push(part); visit(children.get(part.id) ?? []); } };
  visit(roots);
  return out;
}
