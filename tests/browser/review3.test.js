// Milestone 3 review fixes: import races, Restore with a pending save, missing characters, stale choices, picture memory.
import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withPage = async (path, fn) => { const s = await openStudio({ path }); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const reload = async page => { await page.reload(); await waitReady(page); };
const statusMatches = (page, id, re) => page.waitForFunction(([id, src]) => new RegExp(src).test(document.getElementById(id).textContent), [id, re.source], { timeout: 5000 });

// Saves rigs with one picture part each (and optionally a shot using some of them).
const seed = (page, { rigs, shotCast = [] }) => page.evaluate(async ({ rigs, shotCast }) => {
  const { openStore, saveRig, saveAnimation } = await import('/engine/store.js');
  const { starterRig, starterShot } = await import('/engine/starter.js');
  const { addCastMember } = await import('/engine/edit.js');
  const c = document.createElement('canvas'); c.width = c.height = 32; c.getContext('2d').fillRect(0, 0, 32, 32);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const db = await openStore();
  for (const id of rigs) {
    const rig = { ...structuredClone(starterRig), id, name: id };
    rig.parts.find(p => p.id === 'head').shape = { type: 'image', w: 66, h: 74, image: blob, imageId: 'img-' + id };
    await saveRig(db, rig);
  }
  if (shotCast.length) { let shot = starterShot; for (const id of shotCast) shot = addCastMember(shot, id, 0); await saveAnimation(db, shot); }
  db.close();
}, { rigs, shotCast });

test('a picture still decoding when you switch characters is not put on the other character', () => withPage('/characters.html', async page => {
  await page.click('#layers button[data-part="head"]');
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.getContext('2d').fillRect(0, 0, 3000, 2000);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'x.png', { type: 'image/png' }));
    const input = document.getElementById('part-image'); input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    document.getElementById('new-character').click();
  });
  await statusMatches(page, 'save-status', /switched characters/);
  const heads = await page.evaluate(() => Object.values(globalThis.seekerCharacters.rigs).map(r => r.parts.find(p => p.id === 'head').shape.type));
  assert.deepEqual(heads, ['ellipse', 'ellipse']);
}));

test('Restore original with an edit still waiting to save really restores Seeker', () => withPage('/characters.html', async page => {
  page.on('dialog', d => setTimeout(() => d.accept(), 800));
  await page.fill('#character-name', 'Edited Seeker');
  await page.click('#delete-character');
  await page.waitForFunction(() => globalThis.seekerCharacters.rig.name === 'Seeker', null, { timeout: 5000 });
  await page.waitForTimeout(600);
  await reload(page);
  assert.equal(await page.inputValue('#character-name'), 'Seeker');
  assert.deepEqual(await page.evaluate(async () => { const { openStore, loadRigs } = await import('/engine/store.js'); const db = await openStore(); const ids = (await loadRigs(db)).map(r => r.id); db.close(); return ids; }), []);
}));

test('a shot whose character was deleted keeps the shot, shows a stand-in, and saving does not lose it', () => withPage('/animate.html', async page => {
  await page.evaluate(async () => {
    const { openStore, saveAnimation } = await import('/engine/store.js');
    const { starterShot } = await import('/engine/starter.js');
    const { addCastMember } = await import('/engine/edit.js');
    const db = await openStore(); await saveAnimation(db, addCastMember(starterShot, 'gone-1', 0)); db.close();
  });
  await reload(page);
  assert.equal(await page.evaluate(() => document.body.dataset.stage), 'ready');
  assert.deepEqual(await page.evaluate(() => globalThis.seekerAnimate.anim.cast.map(c => c.rigId)), ['seeker', 'gone-1']);
  assert.match(await page.textContent('#save-status'), /deleted/);
  assert.equal(await page.locator('#add-cast option[value="gone-1"]').count(), 0, 'the stand-in cannot be added again');
  await page.click('button[data-fx="shake"]');
  await page.waitForFunction(() => document.body.dataset.saved === 'yes');
  await reload(page);
  assert.deepEqual(await page.evaluate(() => globalThis.seekerAnimate.anim.cast.map(c => c.rigId)), ['seeker', 'gone-1']);
}));

test('adding a character that was deleted in another tab is refused', () => withPage('/animate.html', async page => {
  await seed(page, { rigs: ['rig-x'] });
  await reload(page);
  await page.evaluate(async () => { const { openStore, deleteRig } = await import('/engine/store.js'); const db = await openStore(); await deleteRig(db, 'rig-x'); db.close(); });
  await page.selectOption('#add-cast', 'rig-x');
  await page.click('#add-cast-button');
  await statusMatches(page, 'save-status', /was deleted/);
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.cast.length), 1);
  assert.equal(await page.locator('#add-cast option[value="rig-x"]').count(), 0);
}));

test('after undoing a new choice the swap editor falls back to a choice that exists', () => withPage('/characters.html', async page => {
  await page.click('#layers button[data-part="head"]');
  await page.click('#add-expression');
  await page.fill('#option-name', 'angry');
  await page.click('#add-option');
  await page.click('#undo');
  assert.equal(await page.getAttribute('#swap-options button[data-option="neutral"]', 'aria-pressed'), 'true');
  await page.fill('input[data-swap-w="head"]', '90');
  await page.locator('input[data-swap-w="head"]').blur();
  assert.equal(await page.evaluate(() => globalThis.seekerCharacters.rig.swaps[0].options.neutral.head.w), 90);
}));

test('pictures are stored only as large as the part needs', () => withPage('/characters.html', async page => {
  await page.click('#layers button[data-part="head"]');
  const size = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.getContext('2d').fillRect(0, 0, 3000, 2000);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'x.png', { type: 'image/png' }));
    const input = document.getElementById('part-image'); input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    await new Promise(r => { const t = setInterval(() => { if (globalThis.seekerCharacters.rig.parts.find(p => p.id === 'head').shape.type === 'image') { clearInterval(t); r(); } }, 50); });
    const bitmap = await createImageBitmap(globalThis.seekerCharacters.rig.parts.find(p => p.id === 'head').shape.image);
    return Math.max(bitmap.width, bitmap.height);
  });
  assert.ok(size <= 4 * 74, 'stored at ' + size + ' px');
}));

test('only the pictures of characters in view are decoded', () => withPage('/animate.html', async page => {
  await seed(page, { rigs: ['rig-a', 'rig-b'], shotCast: ['rig-a'] });
  await reload(page);
  assert.deepEqual(await page.evaluate(() => [...globalThis.seekerAnimate.images.keys()]), ['img-rig-a']);
  await page.selectOption('#add-cast', 'rig-b');
  await page.click('#add-cast-button');
  await page.waitForFunction(() => globalThis.seekerAnimate.images.has('img-rig-b'), null, { timeout: 5000 });
  await page.goto(page.url().replace('animate.html', 'characters.html')); await waitReady(page);
  assert.deepEqual(await page.evaluate(() => [...globalThis.seekerCharacters.images.keys()]), []);
  await page.click('button[data-rig="rig-b"]');
  await page.waitForFunction(() => globalThis.seekerCharacters.images.has('img-rig-b'), null, { timeout: 5000 });
}));
