import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';

const withStudio = async (fn, opts) => { const s = await openStudio(opts); try { await waitReady(s.page); await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const saved = page => page.waitForFunction(() => document.body.dataset.saved === 'yes', null, { timeout: 5000 });
const reload = async page => { await page.reload(); await waitReady(page); };

test('an edit survives a reload', () => withStudio(async page => {
  await page.evaluate(() => globalThis.seekerAnimate.show(24));
  await page.click('button[data-fx="impactFlash"]');
  await saved(page);
  await reload(page);
  assert.deepEqual(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.map(c => c.type)), ['impactFlash']);
  assert.equal(await page.locator('.track[data-track="fx"] .clip').count(), 1);
}));

test('Reset shot returns to the starter and can be undone', () => withStudio(async page => {
  page.on('dialog', d => d.accept());
  await page.click('button[data-fx="eyeGlow"]');
  await page.click('#reset');
  const starter = await page.evaluate(async () => JSON.stringify((await import('/engine/starter.js')).starterShot));
  assert.equal(await page.evaluate(() => JSON.stringify(globalThis.seekerAnimate.anim)), starter);
  await page.click('#undo');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.length), 1);
}));

test('declining the reset dialog changes nothing', () => withStudio(async page => {
  page.on('dialog', d => d.dismiss());
  await page.click('button[data-fx="eyeGlow"]');
  await page.click('#reset');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.length), 1);
}));

test('a corrupt saved record falls back to the starter', () => withStudio(async page => {
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('seeker_studio_anim_v1', 1);
    req.onupgradeneeded = () => { for (const s of ['rigs', 'animations']) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }); };
    req.onsuccess = () => { const tx = req.result.transaction('animations', 'readwrite'); tx.objectStore('animations').put({ id: 'shot-1', duration: -1 }); tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
    req.onerror = () => reject(req.error);
  }));
  await reload(page);
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.duration), 6);
  assert.equal(await page.evaluate(() => document.body.dataset.stage), 'ready');
}));

test('when storage is unavailable the editor still works', () => withStudio(async page => {
  assert.match(await page.textContent('#save-status'), /Autosave is off in this browser\./);
  await page.click('button[data-fx="shake"]');
  assert.equal(await page.evaluate(() => globalThis.seekerAnimate.anim.fx.length), 1);
}, { init: () => { IDBFactory.prototype.open = () => { throw new Error('blocked'); }; } }));

test('a saved rig with a picture survives a reload and a damaged rig is skipped', () => withStudio(async page => {
  await page.evaluate(async () => {
    const { openStore, saveRig } = await import('/engine/store.js');
    const { starterRig } = await import('/engine/starter.js');
    const db = await openStore();
    const rig = structuredClone(starterRig);
    rig.id = 'rig-1'; rig.name = 'Rin';
    rig.parts[0].shape = { type: 'image', w: 56, h: 100, image: new Blob([new Uint8Array(1234)], { type: 'image/png' }), imageId: 'img-1' };
    await saveRig(db, rig);
    await new Promise(r => { const tx = db.transaction('rigs', 'readwrite'); tx.objectStore('rigs').put({ id: 'bad' }); tx.oncomplete = r; });
    db.close();
  });
  await reload(page);
  const out = await page.evaluate(async () => {
    const { openStore, loadRigs, deleteRig } = await import('/engine/store.js');
    const db = await openStore();
    const rigs = await loadRigs(db);
    const result = { ids: rigs.map(r => r.id), name: rigs[0]?.name, size: rigs[0]?.parts[0].shape.image.size, isBlob: rigs[0]?.parts[0].shape.image instanceof Blob };
    await deleteRig(db, 'rig-1');
    result.after = (await loadRigs(db)).map(r => r.id);
    db.close();
    return result;
  });
  assert.deepEqual(out, { ids: ['rig-1'], name: 'Rin', size: 1234, isBlob: true, after: [] });
}));
