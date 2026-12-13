// Imported pictures are shrunk on the device before they are stored.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const shrink = (page, w, h, type = 'image/jpeg') => page.evaluate(async ([w, h, type]) => {
  const { shrinkImage } = await import('/engine/images.js');
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#3366ff'; g.fillRect(0, 0, w, h);
  const blob = await new Promise(r => c.toBlob(r, type, 0.9));
  const out = await shrinkImage(blob);
  const bitmap = await createImageBitmap(out.blob);
  return { w: out.w, h: out.h, type: out.blob.type, bw: bitmap.width, bh: bitmap.height };
}, [w, h, type]);

test('a 4032×3024 phone photo is shrunk to 1024×768 PNG', () => withStudio(async page => {
  assert.deepEqual(await shrink(page, 4032, 3024), { w: 1024, h: 768, type: 'image/png', bw: 1024, bh: 768 });
}));

test('a small picture keeps its size', () => withStudio(async page => {
  assert.deepEqual(await shrink(page, 300, 120, 'image/png'), { w: 300, h: 120, type: 'image/png', bw: 300, bh: 120 });
}));

test('bytes that are not a picture reject with a friendly message', () => withStudio(async page => {
  const message = await page.evaluate(async () => {
    const { shrinkImage } = await import('/engine/images.js');
    try { await shrinkImage(new Blob(['not a picture'], { type: 'image/heic' })); return 'resolved'; } catch (e) { return e.message; }
  });
  assert.equal(message, "This picture couldn't be opened. Try a PNG or JPEG.");
}));
