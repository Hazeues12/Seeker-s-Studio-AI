// Seeker Studio: the 3D stage. Same contract as the 2D stage (canvas, load, draw, onPointer),
// so preview, scrubbing and MP4 export share one path. draw(state) is synchronous and pure:
// the same state always paints the same picture (no clocks, no physics time).
import { three, parseVrm, starterModel, disposeVrm } from './models.js';
import { backgrounds } from './starter.js';
import { BONES, boneRotation, FACES, TALK_TO_VRM } from './poses3d.js';
import { drawOverlay, overlayKey } from './overlay2d.js';

const PX_PER_M = 320;
const FOV = 35;
const PICK_RADIUS = 44;
const EXPRESSIONS = ['aa', 'ih', 'ou', 'ee', 'oh', 'blink', ...FACES.filter(f => f !== 'neutral')];
const RAD = Math.PI / 180;

function buildSet(THREE, bg) {
  const set = new THREE.Group();
  // Sky: a big inverted sphere, top colour to bottom colour.
  const sky = new THREE.SphereGeometry(60, 32, 16);
  const [top, bottom] = (bg.sky || [0x0b1030, 0x2a1650]).map(c => new THREE.Color(c));
  const colours = [], pos = sky.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = Math.min(1, Math.max(0, (pos.getY(i) / 60 + 0.2) / 1.2));
    const c = bottom.clone().lerp(top, k);
    colours.push(c.r, c.g, c.b);
  }
  sky.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  set.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false })));
  // The Pink Heart Moon: an unlit disc high behind the roofs.
  const moon = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshBasicMaterial({ color: bg.moon?.fill ?? 0xff7eb6 }));
  moon.position.set(6, 7, -24);
  set.add(moon);
  // Rooftops behind, scrolled by the background-scroll effect.
  const roofs = new THREE.Group();
  const boxes = (bg.rooftops || []).filter(r => r.w < 1000).slice(0, 6);
  boxes.forEach((r, i) => {
    const w = r.w / 60, h = (760 - r.y) / 60;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), new THREE.MeshLambertMaterial({ color: r.fill }));
    box.position.set((r.x + r.w / 2 - 640) / 60, h / 2 - 3, -12 - (i % 2) * 3);
    roofs.add(box);
  });
  set.add(roofs);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 16), new THREE.MeshLambertMaterial({ color: 0xd9d2c5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -2;
  set.add(floor);
  return { set, roofs, tile: 1280 / 60 };
}

// A grey copy of the starter character stands in for a model that is missing from this device.
function greyOut(vrm) {
  vrm.scene.traverse(object => {
    for (const material of [object.material].flat().filter(Boolean)) {
      material.color?.setHex(0x8a8a96);
      material.shadeColorFactor?.setHex(0x55555f);
    }
  });
}

export async function createStage3d(host, { width, height }) {
  const { THREE } = await three();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  host.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.05, 200);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(1, 2, 1.5);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

  // Effects and caption: a 2D canvas on a full-screen quad, re-uploaded only when it changes.
  const paper = document.createElement('canvas');
  paper.width = width;
  paper.height = height;
  const ink = paper.getContext('2d');
  const paperTexture = new THREE.CanvasTexture(paper);
  paperTexture.colorSpace = THREE.SRGBColorSpace;
  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  overlayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: paperTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })));
  let paperKey = null, paperShown = false;

  let set = null, characters = [], loading = 0, disposed = false;
  const v = new THREE.Vector3();

  const project = (castIndex, bone) => {
    const node = characters[castIndex]?.vrm.humanoid.getRawBoneNode(bone);
    if (!node) return null;
    node.getWorldPosition(v).project(camera);
    return { x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height };
  };

  function pickJoint(x, y) {
    let best = null, bestD = PICK_RADIUS;
    characters.forEach((_, castIndex) => {
      for (const bone of BONES) {
        const p = project(castIndex, bone);
        const d = p && Math.hypot(p.x - x, p.y - y);
        if (p && d <= bestD) { bestD = d; best = { castIndex, bone }; }
      }
    });
    return best;
  }

  // Pointer input in stage pixels; the joint is chosen on "down". One finger at a time.
  let handler = null, held = null, heldId = null;
  const toStage = e => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) * width / (box.width || width), y: (e.clientY - box.top) * height / (box.height || height) };
  };
  const emit = (phase, e, joint) => {
    const p = e ? toStage(e) : {};
    handler?.({ phase, castIndex: joint?.castIndex ?? null, bone: joint?.bone ?? null, partId: joint?.bone ?? null, x: p.x, y: p.y });
  };
  const listeners = {
    pointerdown: e => {
      if (held) return;
      const p = toStage(e);
      held = pickJoint(p.x, p.y) ?? { castIndex: null, bone: null };
      heldId = e.pointerId;
      canvas.setPointerCapture?.(e.pointerId);
      emit('down', e, held);
    },
    pointermove: e => { if (held && e.pointerId === heldId) emit('move', e, held); },
    pointerup: e => { if (held && e.pointerId === heldId) { const joint = held; held = null; emit('up', e, joint); } },
    pointercancel: e => { if (held && e.pointerId === heldId) { const joint = held; held = null; emit('cancel', null, joint); } }
  };
  for (const [name, fn] of Object.entries(listeners)) canvas.addEventListener(name, fn);

  return {
    canvas,
    // models: { [id]: { file: Blob, name } }. Each cast member gets its own copy of its model.
    async load(anim, models = {}) {
      const ticket = ++loading;
      const made = [];
      try {
        for (const member of anim.cast || []) {
          const model = models[member.rigId];
          const vrm = await parseVrm(await (model?.file ?? starterModel().file).arrayBuffer());
          if (!model) greyOut(vrm);
          made.push({ vrm, standIn: !model });
        }
      } catch (error) {
        made.forEach(c => disposeVrm(c.vrm));
        throw error;
      }
      if (ticket !== loading || disposed) { made.forEach(c => disposeVrm(c.vrm)); return; }
      for (const c of characters) { scene.remove(c.vrm.scene); disposeVrm(c.vrm); }
      characters = made;
      for (const c of characters) scene.add(c.vrm.scene);
      if (set) { scene.remove(set.set); set.set.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); set = null; }
      const bg = anim.background && backgrounds[anim.background];
      if (bg) { set = buildSet(THREE, bg); scene.add(set.set); }
    },
    draw(state) {
      const cam = state.camera, fx = state.fx || {};
      const wx = (cam.x - width / 2) / PX_PER_M, wy = 1.1 + (height / 2 - cam.y) / PX_PER_M;
      camera.position.set(wx, wy, 4.2 / (cam.zoom || 1));
      camera.lookAt(wx, wy - 0.2, 0);
      if (set) set.roofs.position.x = -((((fx.bgOffset || 0) / 60) % set.tile) + set.tile) % set.tile;
      state.cast.forEach((pose, i) => {
        const c = characters[i];
        if (!c) return;
        const { vrm } = c;
        vrm.scene.position.set((pose.x - 640) / PX_PER_M, (540 - pose.y) / PX_PER_M, 0);
        vrm.scene.scale.setScalar(pose.scale ?? 1);
        vrm.scene.rotation.y = pose.flip ? Math.PI : 0;
        for (const bone of BONES) {
          const node = vrm.humanoid.getNormalizedBoneNode(bone);
          if (!node) continue;
          const r = boneRotation(pose.parts, bone);
          node.rotation.set(r.x * RAD, r.y * RAD, r.z * RAD);
        }
        const em = vrm.expressionManager;
        if (em) {
          for (const name of EXPRESSIONS) if (em.getExpression(name)) em.setValue(name, 0);
          const face = pose.swaps?.face;
          if (FACES.includes(face) && face !== 'neutral' && em.getExpression(face)) em.setValue(face, 1);
          if (em.getExpression('blink')) em.setValue('blink', pose.blink || 0);
          const viseme = TALK_TO_VRM[pose.talk];
          if (viseme && em.getExpression(viseme)) em.setValue(viseme, 1);
        }
        vrm.update(0);
      });
      renderer.clear();
      renderer.render(scene, camera);
      const key = overlayKey(state);
      if (key !== paperKey) {
        paperKey = key;
        paperShown = drawOverlay(ink, state, width, height);
        paperTexture.needsUpdate = true;
      }
      if (paperShown) { renderer.clearDepth(); renderer.render(overlayScene, overlayCamera); }
    },
    onPointer(fn) { handler = fn; },
    pickJoint,
    jointOnStage: project,
    dispose() {
      disposed = true;
      for (const [name, fn] of Object.entries(listeners)) canvas.removeEventListener(name, fn);
      for (const c of characters) disposeVrm(c.vrm);
      characters = [];
      set?.set.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
      paperTexture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}
