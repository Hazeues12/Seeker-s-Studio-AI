// Seeker Studio: animations saved in this browser (IndexedDB), never uploaded.
import { validateRig } from './rig.js';
export const DB_NAME = 'seeker_studio_anim_v1';

const promised = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      for (const name of ['rigs', 'animations']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Storage is busy in another tab.'));
  });
}

export async function saveAnimation(db, anim) {
  const tx = db.transaction('animations', 'readwrite');
  tx.objectStore('animations').put(structuredClone(anim));
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
}

const looksValid = anim => anim && typeof anim === 'object' && anim.duration > 0 && anim.fps > 0 && anim.width > 0 && anim.height > 0 &&
  Array.isArray(anim.cast) && Array.isArray(anim.camera) && (anim.voice === undefined || Array.isArray(anim.voice)) && anim.cast.every(member => Array.isArray(member?.keys) && member.keys.length);

// Resolves to the saved animation, null when nothing is saved, or false when the record is damaged.
export async function loadAnimation(db, id) {
  const record = await promised(db.transaction('animations').objectStore('animations').get(id));
  if (record === undefined) return null;
  return looksValid(record) ? record : false;
}

export async function saveRig(db, rig) {
  const tx = db.transaction('rigs', 'readwrite');
  tx.objectStore('rigs').put(structuredClone(rig));
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
}

// Saved characters; records that are not valid rigs are skipped. A saved 'seeker' overrides the starter.
export async function loadRigs(db) {
  const records = await promised(db.transaction('rigs').objectStore('rigs').getAll());
  return records.filter(record => { try { validateRig(record); return true; } catch { return false; } });
}

export async function deleteRig(db, id) {
  const tx = db.transaction('rigs', 'readwrite');
  tx.objectStore('rigs').delete(id);
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
