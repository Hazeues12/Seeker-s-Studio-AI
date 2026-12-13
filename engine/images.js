// Seeker Studio: pictures used as rig parts. Stored as Blobs; drawn from ImageBitmaps.
// No blob: URLs anywhere, because the MasonAI website's security policy blocks them.

function* pictureShapes(rig) {
  for (const part of rig.parts || []) if (part.shape?.type === 'image') yield part.shape;
  for (const set of rig.swaps || []) for (const shapes of Object.values(set.options || {})) {
    for (const shape of Object.values(shapes || {})) if (shape?.type === 'image') yield shape;
  }
}

// Picture shapes are keyed by `imageId`, not by Blob: every edit copies the rig (structuredClone),
// which makes new Blob objects for the same picture.
export const newImageId = () => 'img-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Map<imageId, ImageBitmap> for every picture in the rigs; pictures that fail to decode are skipped.
export async function decodeImages(rigs, into = new Map()) {
  const todo = new Map();
  for (const rig of rigs) for (const shape of pictureShapes(rig)) {
    if (shape.imageId && shape.image instanceof Blob && !into.has(shape.imageId)) todo.set(shape.imageId, shape.image);
  }
  await Promise.all([...todo].map(async ([id, blob]) => {
    try { into.set(id, await createImageBitmap(blob)); } catch { /* drawn as a placeholder */ }
  }));
  return into;
}

export const PICTURE_ERROR = "This picture couldn't be opened. Try a PNG or JPEG.";

// Shrinks a picture so its longer side is at most `max` pixels (never enlarges) and re-encodes it as PNG.
export async function shrinkImage(blob, max = 1024) {
  let bitmap;
  try { bitmap = await createImageBitmap(blob); } catch { throw new Error(PICTURE_ERROR); }
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error(PICTURE_ERROR);
  return { blob: png, w, h };
}
