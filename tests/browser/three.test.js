import test from 'node:test'; import assert from 'node:assert/strict';
import { openStudio } from './harness.js';

const withBlank = async fn => { const s = await openStudio({ path: '/package.json' }); try { await fn(s.page); assert.deepEqual(s.problems, []); } finally { await s.close(); } };

test('three.js renders under the Mason security policy', () => withBlank(async page => {
  const lit = await page.evaluate(async () => {
    const THREE = await import('/vendor/three/three.module.js');
    await import('/vendor/three/GLTFLoader.js'); await import('/vendor/three/three-vrm.module.js');
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64; document.body.append(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
    camera.position.z = 3;
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff7eb6 })));
    renderer.render(scene, camera);
    const gl = renderer.getContext(), px = new Uint8Array(4);
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return [...px];
  });
  assert.ok(lit[0] > 200 && lit[1] > 80, String(lit));
}));

test('the starter 3D character loads as a VRM', () => withBlank(async page => {
  const info = await page.evaluate(async () => {
    const { GLTFLoader } = await import('/vendor/three/GLTFLoader.js');
    const { VRMLoaderPlugin } = await import('/vendor/three/three-vrm.module.js');
    const { makeStarterVrm } = await import('/engine/starter3d.js');
    const loader = new GLTFLoader(); loader.register(parser => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(makeStarterVrm(), '');
    const vrm = gltf.userData.vrm;
    return { name: vrm.meta.name, arm: !!vrm.humanoid.getNormalizedBoneNode('leftUpperArm'), aa: !!vrm.expressionManager.getExpression('aa'), blink: !!vrm.expressionManager.getExpression('blink') };
  });
  assert.deepEqual(info, { name: 'Seeker 3D', arm: true, aa: true, blink: true });
}));
