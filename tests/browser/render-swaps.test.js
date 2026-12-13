// Swap sets, pictures and blink states drawn by the real renderer under the Mason CSP.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };

// Builds a one-part "face" (or picture) rig, draws it with `swaps`, returns how many pixels match `color`.
const count = (page, { swaps = {}, picture = false, decode = true, color, blink = 0 }) => page.evaluate(async ({ swaps, picture, decode, color, blink }) => {
  const { decodeImages } = await import('/engine/images.js');
  const st = globalThis.seekerAnimate;
  const rect = (w, h, fill) => ({ type: 'rect', w, h, fill });
  let faceShape = rect(200, 200, 0x101040);
  if (picture) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 64, 64);
    faceShape = { type: 'image', w: 200, h: 200, image: await new Promise(r => c.toBlob(r, 'image/png')), imageId: 'img-face' };
  }
  const rig = {
    id: 'test-face', name: 'Face', eyes: ['eye'],
    parts: [
      { id: 'face', parent: null, z: 0, shape: faceShape, pivot: { x: 100, y: 100 }, rest: { x: 0, y: 0, rotation: 0 } },
      { id: 'mouth', parent: 'face', z: 1, shape: rect(20, 6, 0x330000), pivot: { x: 10, y: 3 }, rest: { x: 0, y: 50, rotation: 0 } },
      { id: 'eye', parent: 'face', z: 1, shape: rect(20, 20, 0xffffff), pivot: { x: 10, y: 10 }, rest: { x: 0, y: -40, rotation: 0 } }
    ],
    swaps: [
      { id: 'mouth', label: 'Mouth', kind: 'mouth', parts: ['mouth'], options: { X: { mouth: rect(20, 6, 0x330000) }, E: { mouth: rect(30, 30, 0x00ff00) } } },
      { id: 'eyes', label: 'Eyes', kind: 'eyes', parts: ['eye'], options: { open: { eye: rect(20, 20, 0xffffff) }, closed: { eye: rect(20, 4, 0x0000ff) } } }
    ]
  };
  const anim = { id: 't', duration: 1, fps: 24, width: 1280, height: 720, fx: [], camera: [{ t: 0, ease: 'linear', x: 640, y: 360, zoom: 1 }],
    cast: [{ rigId: rig.id, blink: false, keys: [{ t: 0, ease: 'linear', pose: { x: 640, y: 360, scale: 1, flip: false, parts: {}, swaps } }] }] };
  const images = decode ? await decodeImages([rig]) : new Map();
  st.stage.load(anim, { ...st.rigs, [rig.id]: rig }, images);
  const { evaluate } = await import('/engine/timeline.js');
  const state = evaluate(anim, 0); state.cast[0].blink = blink;
  st.stage.draw(state);
  const src = document.querySelector('#stage canvas');
  const c = new OffscreenCanvas(src.width, src.height); const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const [r0, g0, b0] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r0) < 12 && Math.abs(d[i + 1] - g0) < 12 && Math.abs(d[i + 2] - b0) < 12) n++;
  return n;
}, { swaps, picture, decode, color, blink });

test('a mouth swap option is drawn only when the key chooses it', () => withStudio(async page => {
  assert.ok(await count(page, { swaps: { mouth: 'E' }, color: 0x00ff00 }) > 500);
  assert.equal(await count(page, { swaps: { mouth: 'X' }, color: 0x00ff00 }), 0);
}));

test('a blink shows the closed eye state', () => withStudio(async page => {
  assert.equal(await count(page, { color: 0x0000ff }), 0);
  assert.ok(await count(page, { color: 0x0000ff, blink: 1 }) > 50);
}));

test('a picture part is drawn from its decoded image, and a placeholder without one', () => withStudio(async page => {
  assert.ok(await count(page, { picture: true, color: 0xff0000 }) > 20000);
  assert.equal(await count(page, { picture: true, decode: false, color: 0xff0000 }), 0);
  assert.ok(await count(page, { picture: true, decode: false, color: 0x555566 }) > 20000);
}));
