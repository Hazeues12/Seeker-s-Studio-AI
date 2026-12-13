// Seeker Studio animation engine: which shape each part shows (base, a swap option, a blink state).
// Pure, so the preview and the export pick exactly the same shapes.

// Map<partId, 'base' | '<setId>:<option>'> for one evaluated cast pose ({ blink, swaps }).
export function resolveShapes(rig, pose) {
  const out = new Map(rig.parts.map(part => [part.id, 'base']));
  for (const set of rig.swaps || []) {
    let option = pose.swaps?.[set.id];
    if (set.kind === 'eyes') option = eyeState(set, pose.blink || 0, option);
    else if (set.kind === 'mouth' && option == null && pose.talk) option = mouthState(set, pose.talk);
    const shapes = option != null ? set.options[option] : null;
    if (!shapes) continue;
    for (const id of set.parts) if (shapes[id] && out.has(id)) out.set(id, set.id + ':' + option);
  }
  return out;
}

function eyeState(set, blink, chosen) {
  const has = name => name in set.options;
  if (blink >= 0.6 && has('closed')) return 'closed';
  if (blink >= 0.2) {
    if (has('half')) return 'half';
    if (blink >= 0.4 && has('closed')) return 'closed';
  }
  return chosen ?? (has('open') ? 'open' : null);
}

// Rigs with eye parts but no eye swap set blink by squashing the eye shapes (milestone 1 behaviour).
export const usesEyeScale = rig => !!rig.eyes?.length && !(rig.swaps || []).some(set => set.kind === 'eyes');

// Lip sync: when a set lacks a shape, the closest-looking one it has (Rhubarb's shapes).
export const MOUTH_FALLBACK = { D: ['C', 'B'], E: ['F', 'C', 'B'], F: ['E', 'B'], G: ['B', 'A'], H: ['C', 'B'], C: ['B'], B: ['C'], A: ['X'], X: ['A'] };
function mouthState(set, talk) {
  for (const name of [talk, ...(MOUTH_FALLBACK[talk] || [])]) if (name in set.options) return name;
  return null;
}

// Rigs without a mouth set open their mouth part by stretching it this much (height) per shape.
export const MOUTH_OPEN = { X: 1, A: 1, B: 1.6, C: 2.4, D: 3.2, E: 2.6, F: 2, G: 1.3, H: 2.2 };
export const mouthParts = rig => ((rig.swaps || []).some(set => set.kind === 'mouth') ? [] :
  rig.parts.filter(part => part.id === 'mouth' || /mouth/i.test(part.name || '')).map(part => part.id));
