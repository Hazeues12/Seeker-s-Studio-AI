// Your own characters in Animate: add/remove cast members, move them, set swap options.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async fn => { const s = await openStudio(); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const st = (page, fn) => page.evaluate(fn);
const client = (page, p) => page.evaluate(p => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1280, y: r.top + p.y * r.height / 720 }; }, p);

// Saves a custom character "Rin" whose root part is called "body" and who has a custom face set.
async function seedRin(page) {
  await page.evaluate(async () => {
    const { openStore, saveRig } = await import('/engine/store.js');
    const rect = (w, h, fill) => ({ type: 'rect', w, h, fill });
    const db = await openStore();
    await saveRig(db, {
      id: 'rig-1', name: 'Rin', eyes: [],
      parts: [
        { id: 'body', name: 'Body', parent: null, z: 0, shape: rect(70, 150, 0x202020), pivot: { x: 35, y: 150 }, rest: { x: 0, y: 0, rotation: 0 } },
        { id: 'head', name: 'Head', parent: 'body', z: 1, shape: rect(60, 60, 0xeeccaa), pivot: { x: 30, y: 60 }, rest: { x: 0, y: -150, rotation: 0 } }
      ],
      swaps: [{ id: 'swap-1', label: 'Face', kind: 'custom', parts: ['head'], options: { neutral: { head: rect(60, 60, 0xeeccaa) }, angry: { head: rect(60, 60, 0xff3030) } } }]
    });
    db.close();
  });
  await page.reload(); await waitReady(page);
}

test('a saved character can be added to the shot, moved by its root part, and removed', () => withStudio(async page => {
  await seedRin(page);
  assert.deepEqual(await page.$$eval('#add-cast option', os => os.map(o => o.value)).then(v => v.sort()), ['rig-1', 'seeker']);
  await page.selectOption('#add-cast', 'rig-1');
  await page.click('#add-cast-button');
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.cast.length === 2);
  assert.equal(await st(page, () => globalThis.seekerAnimate.anim.cast[1].rigId), 'rig-1');
  assert.equal(await page.locator('.track[data-track="cast-1"]').count(), 1);
  assert.match(await page.textContent('#cast'), /Rin/);
  await page.locator('#stage canvas').scrollIntoViewIfNeeded();
  const hip = await page.evaluate(() => globalThis.seekerAnimate.stage.pivotOnStage(1, 'body'));
  assert.ok(hip, 'Rin is on the stage');
  const from = await client(page, { x: hip.x, y: hip.y - 60 }), to = await client(page, { x: hip.x - 100, y: hip.y - 60 });
  const x0 = await st(page, () => globalThis.seekerAnimate.anim.cast[1].keys[0].pose.x);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(from.x + (to.x - from.x) * i / 5, from.y);
  await page.mouse.up();
  assert.ok(await st(page, () => globalThis.seekerAnimate.anim.cast[1].keys[0].pose.x) < x0 - 40, 'Rin moved left');
  await page.click('button[data-remove-cast="1"]');
  assert.equal(await page.locator('.track[data-track="cast-1"]').count(), 0);
  assert.equal(await page.isDisabled('button[data-remove-cast="0"]'), true);
  await page.click('#undo');
  assert.equal(await page.locator('.track[data-track="cast-1"]').count(), 1);
}));

test('selecting a key shows the character\'s swap sets and changing one keys it (undoable)', () => withStudio(async page => {
  await seedRin(page);
  await page.selectOption('#add-cast', 'rig-1');
  await page.click('#add-cast-button');
  await page.waitForFunction(() => globalThis.seekerAnimate.anim.cast.length === 2);
  await page.locator('.track[data-track="cast-1"] .key').first().click();
  assert.equal(await page.isVisible('select[data-swap="swap-1"]'), true);
  assert.deepEqual(await page.$$eval('select[data-swap="swap-1"] option', os => os.map(o => o.textContent)), ['(automatic)', 'neutral', 'angry']);
  await page.selectOption('select[data-swap="swap-1"]', 'angry');
  assert.deepEqual(await st(page, () => globalThis.seekerAnimate.anim.cast[1].keys[0].pose.swaps), { 'swap-1': 'angry' });
  await page.click('#undo');
  assert.equal(await st(page, () => globalThis.seekerAnimate.anim.cast[1].keys[0].pose.swaps), undefined);
  await page.locator('.track[data-track="cast-0"] .key').first().click();
  assert.equal(await page.locator('select[data-swap]').count(), 0, 'the starter has no swap sets');
}));

test('a saved shot whose key names a part the character no longer has still opens', () => withStudio(async page => {
  await page.evaluate(async () => {
    const { openStore, saveAnimation } = await import('/engine/store.js');
    const { starterShot } = await import('/engine/starter.js');
    const anim = structuredClone(starterShot); anim.cast[0].keys[0].pose.parts.deletedPart = 40;
    const db = await openStore(); await saveAnimation(db, anim); db.close();
  });
  await page.reload(); await waitReady(page);
  assert.equal(await page.evaluate(() => document.body.dataset.stage), 'ready');
  assert.equal(await st(page, () => globalThis.seekerAnimate.anim.cast[0].keys[0].pose.parts.deletedPart), 40);
}));
