// Seeker Studio: animations, characters and voice recordings saved in this browser (IndexedDB), never uploaded.
// Version 2 added the 'audio' store and version 3 'models' (3D characters); upgrading keeps everything already saved.
import { validateRig } from './rig.js';
export const DB_NAME = 'seeker_studio_anim_v1';

const promised = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      for (const name of ['rigs', 'animations', 'audio', 'models']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      // A newer Studio (another tab, or after an update) needs to upgrade storage: let it, never block it.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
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

// ---- voice recordings: { id, blob, mime, duration } ----
const done = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });

export const newClipId = () => 'clip-' + crypto.randomUUID();

export async function saveClip(db, clip) {
  const tx = db.transaction('audio', 'readwrite');
  tx.objectStore('audio').put({ id: clip.id, blob: clip.blob, mime: clip.mime, duration: clip.duration });
  await done(tx);
}

export async function loadClip(db, id) {
  return (await promised(db.transaction('audio').objectStore('audio').get(id))) ?? null;
}

// Deletes recordings no shot uses any more; resolves to how many were deleted.
export async function pruneClips(db, keepIds) {
  const ids = await promised(db.transaction('audio').objectStore('audio').getAllKeys());
  const gone = ids.filter(id => !keepIds.has(id));
  if (!gone.length) return 0;
  const tx = db.transaction('audio', 'readwrite');
  for (const id of gone) tx.objectStore('audio').delete(id);
  await done(tx);
  return gone.length;
}

// ---- 3D characters (VRM files): { id, name, file: Blob, size } ----
export async function saveModel(db, model) {
  const tx = db.transaction('models', 'readwrite');
  tx.objectStore('models').put({ id: model.id, name: model.name, file: model.file, size: model.size });
  await done(tx);
}

export async function loadModels(db) {
  const records = await promised(db.transaction('models').objectStore('models').getAll());
  return records.filter(record => typeof Blob !== 'undefined' && record?.file instanceof Blob && typeof record.id === 'string');
}

export async function deleteModel(db, id) {
  const tx = db.transaction('models', 'readwrite');
  tx.objectStore('models').delete(id);
  await done(tx);
}
