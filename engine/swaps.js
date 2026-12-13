// Seeker Studio animation engine: which shape each part shows (base, a swap option, a blink state).
// Pure, so the preview and the export pick exactly the same shapes.

// Map<partId, 'base' | '<setId>:<option>'> for one evaluated cast pose ({ blink, swaps }).
export function resolveShapes(rig, pose) {
  const out = new Map(rig.parts.map(part => [part.id, 'base']));
  for (const set of rig.swaps || []) {
    let option = pose.swaps?.[set.id];
    if (set.kind === 'eyes') option = eyeState(set, pose.blink || 0, option);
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
