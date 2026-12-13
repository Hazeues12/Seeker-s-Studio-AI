// Review fixes for milestone 2: stable selection, touch handling, unloadable saves, autosave flush.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async (fn, opts) => { const s = await openStudio(opts); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const client = (page, p) => page.evaluate(p => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1280, y: r.top + p.y * r.height / 720 }; }, p);
const pivot = (page, part) => page.evaluate(part => globalThis.seekerAnimate.stage.pivotOnStage(0, part), part);
const forearm = async page => { const p = await pivot(page, 'armR_lower'), h = await pivot(page, 'handR'); return client(page, { x: (p.x + h.x) / 2, y: (p.y + h.y) / 2 }); };
const keyTimes = page => page.evaluate(() => globalThis.seekerAnimate.anim.cast[0].keys.map(k => k.t));
const anim = page => page.evaluate(() => JSON.stringify(globalThis.seekerAnimate.anim));
const rotation = page => page.evaluate(async () => { const { evaluate } = await import('/engine/timeline.js'); const st = globalThis.seekerAnimate; return evaluate(st.anim, st.frame / st.anim.fps).cast[0].parts.armR_lower ?? 0; });
// Synthetic touch pointer events (iPhone fingers), one pointerId per finger.
const touch = (page, type, pt, id, onCanvas = type === 'pointerdown' || type === 'pointercancel') => page.evaluate(([type, pt, id, onCanvas]) => {
  const el = onCanvas ? document.querySelector('#stage canvas') : document;
  el.dispatchEvent(new PointerEvent(type, { clientX: pt.x, clientY: pt.y, pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1 }));
}, [type, pt, id, onCanvas]);
const putSaved = (page, mutate) => page.evaluate(async src => {
  const { starterShot } = await import('/engine/starter.js');
  const bad = structuredClone(starterShot);
  if (src === 'rig') bad.cast[0].rigId = 'custom-1';
  if (src === 'ease') bad.cast[0].keys[1].ease = 'bounce';
  if (src === 'width') delete bad.width;
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('seeker_studio_anim_v1', 1);
    req.onsuccess = () => { const tx = req.result.transaction('animations', 'readwrite'); tx.objectStore('animations').put(bad); tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
    req.onerror = () => reject(req.error);
  });
}, mutate);

test('Delete removes the key the user selected even after a drag inserts an earlier key', () => withStudio(async page => {
  const before = await keyTimes(page);
  await page.locator('.track[data-track="cast-0"] .key').nth(before.length - 1).click();
  await page.evaluate(() => globalThis.seekerAnimate.show(6));
  const a = await forearm(page);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(a.x + 6 * i, a.y + 8 * i);
  await page.mouse.up();
  assert.match(await page.textContent('#selection-label'), /6\.00 s/);
  await page.click('#delete-selection');
  const after = await keyTimes(page);
  assert.ok(!after.includes(6) && after.includes(5), JSON.stringify(after));
}));

test('a second finger does not drive the first finger\'s drag', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(12));
  const a = await forearm(page);
  await touch(page, 'pointerdown', a, 1);
  await touch(page, 'pointermove', { x: a.x + 20, y: a.y + 20 }, 1);
  const afterFirst = await rotation(page);
  const sky = await client(page, { x: 100, y: 60 });
  await touch(page, 'pointerdown', sky, 2);
  await touch(page, 'pointermove', { x: sky.x + 15, y: sky.y + 5 }, 2);
  assert.ok(Math.abs(await rotation(page) - afterFirst) < 0.01, 'second finger changed the pose');
  await touch(page, 'pointerup', sky, 2);
  await touch(page, 'pointerup', { x: a.x + 20, y: a.y + 20 }, 1);
}));

test('an iOS gesture cancelling the touch undoes the drag in progress', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(12));
  const original = await anim(page), a = await forearm(page);
  await touch(page, 'pointerdown', a, 1);
  await touch(page, 'pointermove', { x: a.x + 20, y: a.y + 20 }, 1);
  assert.notEqual(await anim(page), original);
  await touch(page, 'pointercancel', { x: a.x + 20, y: a.y + 20 }, 1);
  assert.equal(await anim(page), original);
  assert.equal(await page.isDisabled('#undo'), true);
  // a later touch on empty sky must not revive the cancelled drag
  const sky = await client(page, { x: 100, y: 60 });
  await touch(page, 'pointerdown', sky, 2);
  await touch(page, 'pointermove', { x: sky.x + 15, y: sky.y + 5 }, 2);
  await touch(page, 'pointerup', { x: sky.x + 15, y: sky.y + 5 }, 2);
  assert.equal(await anim(page), original);
}));

test('a jittery tap (a couple of pixels) does not add a key', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(12));
  const before = await keyTimes(page), a = await forearm(page);
  await touch(page, 'pointerdown', a, 1);
  await touch(page, 'pointermove', { x: a.x + 2, y: a.y + 1 }, 1);
  await touch(page, 'pointerup', { x: a.x + 2, y: a.y + 1 }, 1);
  assert.deepEqual(await keyTimes(page), before);
  assert.equal(await page.isDisabled('#undo'), true);
}));

for (const [name, mutate] of [
  // an unknown character keeps the shot with a stand-in instead (review3.test.js)
  ['an unknown ease', 'ease'], ['no width', 'width']
]) {
  test(`a saved shot with ${name} opens the starter instead of breaking the editor`, () => withStudio(async page => {
    await putSaved(page, mutate);
    await page.reload(); await waitReady(page);
    assert.equal(await page.evaluate(() => document.body.dataset.stage), 'ready');
    const starter = await page.evaluate(async () => JSON.stringify((await import('/engine/starter.js')).starterShot));
    assert.equal(await anim(page), starter);
    assert.match(await page.textContent('#save-status'), /couldn't be opened/);
  }));
}

test('leaving the page saves a pending edit right away', () => withStudio(async page => {
  await page.click('button[data-fx="shake"]');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForFunction(() => document.body.dataset.saved === 'yes', null, { timeout: 200 });
}));

test('a storage open that never answers does not stop the stage from starting', () => withStudio(async page => {
  assert.match(await page.textContent('#save-status'), /Autosave is off in this browser\./);
}, { init: () => { IDBFactory.prototype.open = () => ({}); } }));
