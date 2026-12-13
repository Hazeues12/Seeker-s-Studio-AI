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
    const req = indexedDB.open('seeker_studio_anim_v1');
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

// A page with no Studio script, so the test controls when the database first opens.
const withBlank = async fn => { const s = await openStudio({ path: '/package.json' }); try { await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };

test('upgrading storage keeps saved characters and shots and adds voice storage', () => withBlank(async page => {
  const result = await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('seeker_studio_anim_v1', 1);
      req.onupgradeneeded = () => { for (const s of ['rigs', 'animations']) req.result.createObjectStore(s, { keyPath: 'id' }); };
      req.onsuccess = () => {
        const tx = req.result.transaction(['rigs', 'animations'], 'readwrite');
        tx.objectStore('rigs').put({ id: 'rig-9', name: 'Old' }); tx.objectStore('animations').put({ id: 'shot-1', duration: 3 });
        tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    const { openStore } = await import('/engine/store.js');
    const db = await openStore();
    const get = (store, id) => new Promise(r => { db.transaction(store).objectStore(store).get(id).onsuccess = e => r(e.target.result); });
    return { version: db.version, stores: [...db.objectStoreNames].sort(), rig: (await get('rigs', 'rig-9'))?.name, shot: (await get('animations', 'shot-1'))?.duration };
  });
  assert.deepEqual(result, { version: 3, stores: ['animations', 'audio', 'models', 'rigs'], rig: 'Old', shot: 3 });
}));

test('voice recordings are kept, looked up and pruned', () => withBlank(async page => {
  const result = await page.evaluate(async () => {
    const { openStore, saveClip, loadClip, pruneClips, newClipId } = await import('/engine/store.js');
    const db = await openStore();
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 251);
    await saveClip(db, { id: 'a', blob: new Blob([bytes], { type: 'audio/wav' }), mime: 'audio/wav', duration: 1.5 });
    await saveClip(db, { id: 'b', blob: new Blob([new Uint8Array(3)]), mime: 'audio/wav', duration: 0.1 });
    const a = await loadClip(db, 'a');
    const same = new Uint8Array(await a.blob.arrayBuffer()).every((v, i) => v === bytes[i]);
    const removed = await pruneClips(db, new Set(['a']));
    return { same, mime: a.mime, duration: a.duration, missing: await loadClip(db, 'zzz'), removed, b: await loadClip(db, 'b'), aStill: !!(await loadClip(db, 'a')), id: newClipId() };
  });
  assert.equal(result.same, true); assert.equal(result.mime, 'audio/wav'); assert.equal(result.duration, 1.5);
  assert.equal(result.missing, null); assert.equal(result.removed, 1); assert.equal(result.b, null); assert.equal(result.aStill, true);
  assert.match(result.id, /^clip-[0-9a-f-]{36}$/);
}));

test('upgrading to version 3 keeps voices and characters and adds 3D character storage', () => withBlank(async page => {
  const result = await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('seeker_studio_anim_v1', 2);
      req.onupgradeneeded = () => { for (const s of ['rigs', 'animations', 'audio']) req.result.createObjectStore(s, { keyPath: 'id' }); };
      req.onsuccess = () => {
        const tx = req.result.transaction(['rigs', 'audio'], 'readwrite');
        tx.objectStore('rigs').put({ id: 'rig-9', name: 'Old' }); tx.objectStore('audio').put({ id: 'clip-1', blob: new Blob(['x']), mime: 'audio/wav', duration: 1 });
        tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    const { openStore, loadClip, saveModel, loadModels, deleteModel } = await import('/engine/store.js');
    const db = await openStore();
    const clip = await loadClip(db, 'clip-1');
    await saveModel(db, { id: 'model-1', name: 'Hero', file: new Blob([new Uint8Array(8)], { type: 'model/gltf-binary' }), size: 8 });
    const tx = db.transaction('models', 'readwrite'); tx.objectStore('models').put({ id: 'broken', name: 'No file' });
    await new Promise(r => { tx.oncomplete = r; });
    const listed = (await loadModels(db)).map(m => [m.id, m.name, m.size, m.file instanceof Blob]);
    await deleteModel(db, 'model-1');
    return { version: db.version, stores: [...db.objectStoreNames].sort(), clip: !!clip, listed, after: (await loadModels(db)).length };
  });
  assert.deepEqual(result, { version: 3, stores: ['animations', 'audio', 'models', 'rigs'], clip: true, listed: [['model-1', 'Hero', 8, true]], after: 0 });
}));
