import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async (fn, viewport) => {
  const s = await openStudio();
  try {
    if (viewport) await s.page.setViewportSize(viewport);
    await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []);
  } finally { await s.close(); }
};
const anim = page => page.evaluate(() => JSON.stringify(globalThis.seekerAnimate.anim));
// Converts stage pixels to page (client) pixels.
const client = (page, p) => page.evaluate(p => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1280, y: r.top + p.y * r.height / 720 }; }, p);
const pivot = (page, part) => page.evaluate(part => globalThis.seekerAnimate.stage.pivotOnStage(0, part), part);
const evalAt = (page, t) => page.evaluate(async t => { const { evaluate } = await import('/engine/timeline.js'); return evaluate(globalThis.seekerAnimate.anim, t).cast[0]; }, t);
async function drag(page, from, to, steps = 5) {
  const a = await client(page, from), b = await client(page, to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps);
  await page.mouse.up();
}
const forearmMid = async page => { const p = await pivot(page, 'armR_lower'), h = await pivot(page, 'handR'); return { p, m: { x: (p.x + h.x) / 2, y: (p.y + h.y) / 2 } }; };
const rotateAround = (p, m, deg) => { const r = deg * Math.PI / 180, dx = m.x - p.x, dy = m.y - p.y; return { x: p.x + dx * Math.cos(r) - dy * Math.sin(r), y: p.y + dx * Math.sin(r) + dy * Math.cos(r) }; };

test('dragging the right forearm creates a key and changes the pose', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(12));
  const before = (await evalAt(page, 0.5)).parts.armR_lower ?? 0;
  const { p, m } = await forearmMid(page);
  await drag(page, m, rotateAround(p, m, 35));
  assert.ok(await page.locator('.track[data-track="cast-0"] .key[data-time="0.5"]').count() === 1);
  const after = (await evalAt(page, 0.5)).parts.armR_lower;
  assert.ok(Math.abs(after - before - 35) < 3, `armR_lower ${before} -> ${after}`);
}));

test('dragging the torso moves the character', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(0));
  const before = await evalAt(page, 0), hip = await pivot(page, 'torso');
  const start = { x: hip.x, y: hip.y - 70 };
  const zoom = await page.evaluate(async () => { const { evaluate } = await import('/engine/timeline.js'); return evaluate(globalThis.seekerAnimate.anim, 0).camera.zoom; });
  await drag(page, start, { x: start.x + 100, y: start.y });
  const after = await evalAt(page, 0);
  assert.ok(Math.abs(after.x - before.x - 100 / zoom) < 3, `x ${before.x} -> ${after.x}`);
  assert.ok(Math.abs(after.y - before.y) < 3);
}));

test('one drag is one undo step', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(12));
  const original = await anim(page), { p, m } = await forearmMid(page);
  await drag(page, m, rotateAround(p, m, 40), 8);
  assert.notEqual(await anim(page), original);
  await page.click('#undo');
  assert.equal(await anim(page), original);
  assert.equal(await page.isDisabled('#undo'), true);
}));

test('a flipped character rotates in the direction of the drag', () => withStudio(async page => {
  await page.evaluate(() => { const st = globalThis.seekerAnimate; st.edit(a => { const n = structuredClone(a); n.cast[0].keys.forEach(k => { k.pose.flip = true; }); return n; }); st.show(12); });
  const angle = async () => { const p = await pivot(page, 'armR_lower'), h = await pivot(page, 'handR'); return Math.atan2(h.y - p.y, h.x - p.x) * 180 / Math.PI; };
  const before = await angle(), { p, m } = await forearmMid(page);
  await drag(page, m, rotateAround(p, m, 30));
  let delta = (await angle()) - before; delta = ((delta + 540) % 360) - 180;
  assert.ok(Math.abs(delta - 30) < 4, 'screen rotation ' + delta);
}));

test('tapping a key selects it; ease change and delete work', () => withStudio(async page => {
  const keys = page.locator('.track[data-track="cast-0"] .key');
  const count = await keys.count();
  await keys.nth(2).click();
  assert.equal(await page.isVisible('#selection'), true);
  assert.equal(await page.inputValue('#scrub'), String(Math.round(1.5 * 24)));
  await page.selectOption('#ease', 'linear');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.cast[0].keys[2].ease), 'linear');
  await page.click('#delete-selection');
  assert.equal(await keys.count(), count - 1);
  assert.equal(await page.isVisible('#selection'), false);
}));

test('the last camera key cannot be deleted', () => withStudio(async page => {
  await page.click('button[data-camera="hold"]');
  await page.locator('.track[data-track="camera"] .key').first().click();
  assert.equal(await page.isDisabled('#delete-selection'), true);
}));

test('Pull back sets zoom 1.25 to 1 and undo restores', () => withStudio(async page => {
  const original = await anim(page);
  await page.click('button[data-camera="pullBack"]');
  assert.deepEqual(await page.evaluate(() => globalThis.seekerAnimate.anim.camera.map(k => k.zoom)), [1.25, 1]);
  await page.click('#undo');
  assert.equal(await anim(page), original);
}));

test('effect buttons add clips at the playhead; delete and undo work', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(24));
  for (const type of ['impactFlash', 'speedLines', 'eyeGlow', 'bgScroll', 'shake']) await page.click(`button[data-fx="${type}"]`);
  const fx = await page.evaluate(() => globalThis.seekerAnimate.anim.fx.map(c => [c.type, c.start]));
  assert.deepEqual(fx, [['impactFlash', 1], ['speedLines', 1], ['eyeGlow', 1], ['bgScroll', 0], ['shake', 1]]);
  assert.equal(await page.locator('.track[data-track="fx"] .clip').count(), 5);
  await page.locator('.track[data-track="fx"] .clip').first().click();
  assert.match(await page.textContent('#selection-label'), /Impact flash/);
  await page.click('#delete-selection');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.length), 4);
  await page.click('#undo');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.length), 5);
}));

test('iPhone-size layout: no sideways scrolling and every control is at least 44px', () => withStudio(async page => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.evaluate(() => globalThis.seekerAnimate.show(24));
  await page.click('button[data-fx="impactFlash"]');
  await page.locator('.track[data-track="cast-0"] .key').first().click();
  const sizes = await page.$$eval('button:not([hidden]), select', els => els.filter(e => e.offsetParent).map(e => [e.id || e.dataset.fx || e.dataset.camera || e.className, e.getBoundingClientRect().height, e.getBoundingClientRect().width]));
  for (const [name, h, w] of sizes) assert.ok(h >= 44 && w >= 44, `${name} is ${w}x${h}`);
}, { width: 390, height: 844 }));
