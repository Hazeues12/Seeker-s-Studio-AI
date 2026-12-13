import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio, waitReady } from './harness.js';
import { makeStarterVrm } from '../../engine/starter3d.js';

const withCharacters = async fn => { const s = await openStudio({ path: '/characters.html' }); try { await waitReady(s.page); await fn(s.page, s); assert.deepEqual(s.problems, []); } finally { await s.close(); } };
const modelCount = page => page.evaluate(() => new Promise(resolve => {
  const req = indexedDB.open('seeker_studio_anim_v1');
  req.onsuccess = () => { const r = req.result.transaction('models').objectStore('models').count(); r.onsuccess = () => { req.result.close(); resolve(r.result); }; };
}));
const importModel = async (page, buffer, name) => {
  await page.setInputFiles('#import-model', { name, mimeType: 'application/octet-stream', buffer });
  await page.waitForFunction(() => !/Opening/.test(document.getElementById('model-status').textContent), null, { timeout: 15000 });
};
const names = page => page.$$eval('#models li[data-model]', items => items.map(li => li.dataset.model));

test('a VRM character is imported, kept after a reload, and can be deleted', () => withCharacters(async page => {
  assert.deepEqual(await names(page), ['starter-3d']);
  assert.equal(await page.locator('#models li[data-model="starter-3d"] [data-delete-model]').count(), 0);
  await importModel(page, Buffer.from(makeStarterVrm()), 'hero.vrm');
  assert.equal((await names(page)).length, 2);
  assert.match(await page.textContent('#models'), /Seeker 3D/);
  await page.reload(); await waitReady(page);
  assert.equal((await names(page)).length, 2);
  await page.click('#models [data-delete-model]');
  await page.waitForFunction(() => document.querySelectorAll('#models li[data-model]').length === 1);
  assert.equal(await modelCount(page), 0);
}));

test('too-big and non-VRM files give plain messages and store nothing', () => withCharacters(async page => {
  await importModel(page, Buffer.alloc(31 * 1024 * 1024), 'huge.vrm');
  assert.equal(await page.textContent('#model-status'), 'That 3D character is too big (over 30 MB).');
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  await importModel(page, png, 'x.vrm');
  assert.equal(await page.textContent('#model-status'), "This file isn't a VRM 3D character. Export one from VRoid Studio.");
  assert.equal(await modelCount(page), 0);
  assert.deepEqual(await names(page), ['starter-3d']);
}));

test('a 3D character in the 3D shot cannot be deleted', () => withCharacters(async page => {
  await importModel(page, Buffer.from(makeStarterVrm()), 'hero.vrm');
  const id = (await names(page)).find(n => n !== 'starter-3d');
  await page.evaluate(id => new Promise(resolve => {
    const req = indexedDB.open('seeker_studio_anim_v1');
    req.onsuccess = () => {
      const tx = req.result.transaction('animations', 'readwrite');
      tx.objectStore('animations').put({ id: 'shot-3d-1', duration: 6, fps: 24, width: 1280, height: 720, mode3d: true, camera: [], cast: [{ rigId: id, keys: [{ t: 0, pose: { x: 640, y: 540, scale: 1, parts: {} } }] }] });
      tx.oncomplete = () => { req.result.close(); resolve(); };
    };
  }), id);
  await page.click('#models [data-delete-model]');
  await page.waitForFunction(() => /is in your 3D shot/.test(document.getElementById('model-status').textContent));
  assert.equal(await page.textContent('#model-status'), 'Seeker 3D is in your 3D shot. Remove them from the shot in Animate first.');
  assert.equal(await modelCount(page), 1);
}));
