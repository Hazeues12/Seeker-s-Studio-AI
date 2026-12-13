import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };

// Loads the starter shot plus `fx` (and optional cast patch) and renders it at time t; returns pixel stats.
const render = (page, fx, t, opts = {}) => page.evaluate(async ({ fx, t, opts }) => {
  const { evaluate } = await import('/engine/timeline.js');
  const st = globalThis.seekerAnimate;
  const anim = { ...structuredClone(st.anim), fx };
  if (opts.blink === false) anim.cast[0].blink = false;
  st.stage.load(anim, st.rigs);
  const state = evaluate(anim, t);
  if (opts.forceBlink != null) state.cast[0].blink = opts.forceBlink;
  st.stage.draw(state);
  const src = document.querySelector('#stage canvas');
  const c = new OffscreenCanvas(src.width, src.height); const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let lum = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 101) { lum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
  const row = []; for (let x = 0; x < c.width; x += 7) { const i = (560 * c.width + x) * 4; row.push(d[i], d[i + 1], d[i + 2]); }
  return { lum: lum / n, url: src.toDataURL(), row: row.join(',') };
}, { fx, t, opts });

const clip = (type, start, end, params = {}) => ({ id: 'fx-1', type, start, end, params });

test('impact flash brightens the frame', () => withStudio(async page => {
  const fx = [clip('impactFlash', 1, 1.3, { color: 0xffffff })];
  const before = await render(page, fx, 0.9, { blink: false }), during = await render(page, fx, 1, { blink: false });
  assert.ok(during.lum - before.lum > 60, `luminance ${before.lum} -> ${during.lum}`);
}));

test('speed lines change the picture only inside the clip', () => withStudio(async page => {
  const fx = [clip('speedLines', 1, 2, { angle: 0, count: 28, color: 0xffffff })];
  assert.notEqual((await render(page, fx, 1.5, { blink: false })).url, (await render(page, [], 1.5, { blink: false })).url);
  assert.equal((await render(page, fx, 0.5, { blink: false })).url, (await render(page, [], 0.5, { blink: false })).url);
}));

test('background run moves the rooftops', () => withStudio(async page => {
  const fx = [clip('bgScroll', 0, 6, { speed: 600 })];
  assert.notEqual((await render(page, fx, 0, { blink: false })).row, (await render(page, fx, 1, { blink: false })).row);
  // The camera moves a little over time too, so compare two shots that differ only by the scroll.
  assert.notEqual((await render(page, fx, 1, { blink: false })).row, (await render(page, [], 1, { blink: false })).row);
}));

test('eye glow changes the picture', () => withStudio(async page => {
  const fx = [clip('eyeGlow', 1, 3, { color: 0xb48cff })];
  assert.notEqual((await render(page, fx, 2, { blink: false })).url, (await render(page, [], 2, { blink: false })).url);
}));

test('blink squashes the eyes', () => withStudio(async page => {
  assert.notEqual((await render(page, [], 0.5, { forceBlink: 1 })).url, (await render(page, [], 0.5, { forceBlink: 0 })).url);
}));

test('pivotOnStage maps the head pivot inside the canvas and toWorld inverts the camera', () => withStudio(async page => {
  const r = await page.evaluate(() => {
    const st = globalThis.seekerAnimate; st.show(0);
    const p = st.stage.pivotOnStage(0, 'head'); const w = st.stage.toWorld(640, 360);
    return { p, w };
  });
  assert.ok(r.p.x > 0 && r.p.x < 1280 && r.p.y > 0 && r.p.y < 720, JSON.stringify(r.p));
  assert.ok(Math.abs(r.w.x - 640) < 1 && Math.abs(r.w.y - 360) < 1, JSON.stringify(r.w)); // camera at rest at t=0
}));

test('pointer down on the head reports partId head, and moves repeat it', () => withStudio(async page => {
  const pt = await page.evaluate(() => {
    const st = globalThis.seekerAnimate; st.show(0);
    globalThis.__events = []; st.stage.onPointer(e => globalThis.__events.push(e));
    const p = st.stage.pivotOnStage(0, 'head'); const r = document.querySelector('#stage canvas').getBoundingClientRect();
    return { x: r.left + p.x * r.width / 1280, y: r.top + (p.y - 30) * r.height / 720 };
  });
  await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x + 40, pt.y + 10); await page.mouse.up();
  const events = await page.evaluate(() => globalThis.__events);
  assert.equal(events[0].phase, 'down'); assert.equal(events[0].partId, 'head'); assert.equal(events[0].castIndex, 0);
  const move = events.find(e => e.phase === 'move'); assert.equal(move.partId, 'head');
  assert.equal(events.at(-1).phase, 'up');
}));
