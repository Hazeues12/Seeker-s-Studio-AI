// Seeker Studio: pictures used as rig parts. Stored as Blobs; drawn from ImageBitmaps.
// No blob: URLs anywhere, because the MasonAI website's security policy blocks them.

function* imageBlobs(rig) {
  for (const part of rig.parts || []) if (part.shape?.type === 'image') yield part.shape.image;
  for (const set of rig.swaps || []) for (const shapes of Object.values(set.options || {})) {
    for (const shape of Object.values(shapes || {})) if (shape?.type === 'image') yield shape.image;
  }
}

// Map<Blob, ImageBitmap> for every picture in the rigs; pictures that fail to decode are skipped.
export async function decodeImages(rigs) {
  const images = new Map();
  const blobs = new Set();
  for (const rig of rigs) for (const blob of imageBlobs(rig)) if (blob instanceof Blob) blobs.add(blob);
  await Promise.all([...blobs].map(async blob => {
    try { images.set(blob, await createImageBitmap(blob)); } catch { /* drawn as a placeholder */ }
  }));
  return images;
}
