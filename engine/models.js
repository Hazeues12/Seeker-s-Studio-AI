// Seeker Studio: 3D characters (VRM files, e.g. made free in VRoid Studio).
// Parsed from bytes with three.js + three-vrm (no blob: URLs, which the Mason security policy blocks).
import { makeStarterVrm, STARTER_MODEL_ID, STARTER_MODEL_NAME } from './starter3d.js';

export const MAX_MODEL_BYTES = 30 * 1024 * 1024;
export const MODEL_TOO_BIG = 'That 3D character is too big (over 30 MB).';
export const MODEL_ERROR = "This file isn't a VRM 3D character. Export one from VRoid Studio.";
const MAX_TEXTURE = 2048;

let libs = null;
// three.js is only downloaded when a 3D character is first needed.
export async function three() {
  libs ??= Promise.all([import('../vendor/three/three.module.js'), import('../vendor/three/GLTFLoader.js'), import('../vendor/three/three-vrm.module.js')])
    .then(([THREE, { GLTFLoader }, VRM]) => ({ THREE, GLTFLoader, VRM }));
  return libs;
}

// Textures over 2048 px are scaled down so phones do not run out of memory.
function shrinkTextures(THREE, scene) {
  const done = new Set();
  scene.traverse(object => {
    for (const material of [object.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) {
        if (!value?.isTexture || done.has(value)) continue;
        done.add(value);
        const image = value.image;
        const big = image && Math.max(image.width || 0, image.height || 0);
        if (!(big > MAX_TEXTURE)) continue;
        const k = MAX_TEXTURE / big, canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * k); canvas.height = Math.round(image.height * k);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        value.image = canvas;
        value.needsUpdate = true;
      }
    }
  });
}

export async function parseVrm(arrayBuffer) {
  const { THREE, GLTFLoader, VRM } = await three();
  let gltf;
  try {
    const loader = new GLTFLoader();
    loader.register(parser => new VRM.VRMLoaderPlugin(parser));
    gltf = await loader.parseAsync(arrayBuffer, '');
  } catch {
    throw new Error(MODEL_ERROR);
  }
  const vrm = gltf.userData.vrm;
  if (!vrm?.humanoid) throw new Error(MODEL_ERROR);
  VRM.VRMUtils.removeUnnecessaryVertices?.(gltf.scene);
  VRM.VRMUtils.combineSkeletons?.(gltf.scene);
  shrinkTextures(THREE, vrm.scene);
  return vrm;
}

// Checks an imported file; resolves to { name, vrm } or rejects with a plain message.
export async function checkModelFile(file) {
  if (file.size > MAX_MODEL_BYTES) throw new Error(MODEL_TOO_BIG);
  const vrm = await parseVrm(await file.arrayBuffer());
  const name = String(vrm.meta?.name || vrm.meta?.title || file.name.replace(/\.vrm$/i, '') || '3D character').trim().slice(0, 60);
  return { name, vrm };
}

// The built-in character: never stored, never deleted.
export const starterModel = () => ({ id: STARTER_MODEL_ID, name: STARTER_MODEL_NAME, file: new Blob([makeStarterVrm()], { type: 'model/gltf-binary' }), starter: true });

export const disposeVrm = vrm => vrm && three().then(({ VRM }) => VRM.VRMUtils.deepDispose(vrm.scene));
