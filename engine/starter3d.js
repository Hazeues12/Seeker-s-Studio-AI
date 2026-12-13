// Seeker Studio: the built-in 3D starter character, "Seeker 3D", generated as a VRM 1.0 file in code
// (our own blocky chibi design; no binary asset is stored). Body parts are rigid boxes parented to the
// humanoid bones, like the 2D puppet's parts; the face moves with morph-target expressions.
// Runs in browsers and in Node, so tests use the same file as the app.

export const STARTER_MODEL_ID = 'starter-3d';
export const STARTER_MODEL_NAME = 'Seeker 3D';

const C = { hoodie: 0x2c3e7a, skin: 0xf2d0b8, hair: 0x1b1b2a, eyes: 0xff7eb6, mouth: 0x8a3b4a, pants: 0x1e2540, shoes: 0xe9e6f2 };
const EXPRESSIONS = ['aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'happy', 'angry', 'sad', 'surprised'];

// Bones: [name, parent, local translation]. VRM 1.0 faces +Z, so the character's left is +X.
const BONES = [
  ['hips', null, [0, 0.62, 0]],
  ['spine', 'hips', [0, 0.08, 0]],
  ['chest', 'spine', [0, 0.14, 0]],
  ['neck', 'chest', [0, 0.16, 0]],
  ['head', 'neck', [0, 0.05, 0]],
  ['leftUpperArm', 'chest', [0.17, 0.12, 0]], ['leftLowerArm', 'leftUpperArm', [0.2, 0, 0]], ['leftHand', 'leftLowerArm', [0.18, 0, 0]],
  ['rightUpperArm', 'chest', [-0.17, 0.12, 0]], ['rightLowerArm', 'rightUpperArm', [-0.2, 0, 0]], ['rightHand', 'rightLowerArm', [-0.18, 0, 0]],
  ['leftUpperLeg', 'hips', [0.08, -0.04, 0]], ['leftLowerLeg', 'leftUpperLeg', [0, -0.27, 0]], ['leftFoot', 'leftLowerLeg', [0, -0.27, 0]],
  ['rightUpperLeg', 'hips', [-0.08, -0.04, 0]], ['rightLowerLeg', 'rightUpperLeg', [0, -0.27, 0]], ['rightFoot', 'rightLowerLeg', [0, -0.27, 0]]
];

// Boxes on each bone: [colour, centre, size, tag]. Tags mark the face boxes that expressions move.
const box = (colour, centre, size, tag = null) => ({ colour, centre, size, tag });
const side = (s, parts) => parts.map(([colour, [x, y, z], size, tag]) => box(colour, [s * x, y, z], size, tag));
const PARTS = {
  hips: [box('pants', [0, 0, 0], [0.26, 0.12, 0.16])],
  spine: [box('hoodie', [0, 0.1, 0], [0.3, 0.26, 0.18])],
  chest: [box('hoodie', [0, 0.07, 0], [0.34, 0.18, 0.2]), box('hoodie', [0, 0.12, -0.11], [0.3, 0.16, 0.04])],
  neck: [box('skin', [0, 0.03, 0], [0.08, 0.08, 0.08])],
  head: [
    box('skin', [0, 0.2, 0], [0.42, 0.4, 0.36]),
    box('hair', [0, 0.38, 0], [0.46, 0.1, 0.4]), box('hair', [0, 0.24, -0.15], [0.46, 0.34, 0.1]),
    box('hair', [0.2, 0.25, 0.02], [0.06, 0.26, 0.34]), box('hair', [-0.2, 0.25, 0.02], [0.06, 0.26, 0.34]),
    box('hair', [0, 0.33, 0.17], [0.4, 0.06, 0.04]),
    box('eyes', [0.09, 0.19, 0.182], [0.07, 0.09, 0.01], 'eyeL'), box('eyes', [-0.09, 0.19, 0.182], [0.07, 0.09, 0.01], 'eyeR'),
    box('hair', [0.09, 0.265, 0.182], [0.09, 0.02, 0.01], 'browL'), box('hair', [-0.09, 0.265, 0.182], [0.09, 0.02, 0.01], 'browR'),
    box('mouth', [0, 0.08, 0.182], [0.08, 0.016, 0.01], 'mouth')
  ],
  leftUpperArm: side(1, [['hoodie', [0.1, 0, 0], [0.2, 0.1, 0.1]]]), leftLowerArm: side(1, [['hoodie', [0.09, 0, 0], [0.18, 0.09, 0.09]]]), leftHand: side(1, [['skin', [0.05, 0, 0], [0.1, 0.08, 0.08]]]),
  rightUpperArm: side(-1, [['hoodie', [0.1, 0, 0], [0.2, 0.1, 0.1]]]), rightLowerArm: side(-1, [['hoodie', [0.09, 0, 0], [0.18, 0.09, 0.09]]]), rightHand: side(-1, [['skin', [0.05, 0, 0], [0.1, 0.08, 0.08]]]),
  leftUpperLeg: [box('pants', [0, -0.135, 0], [0.11, 0.27, 0.11])], leftLowerLeg: [box('pants', [0, -0.135, 0], [0.1, 0.27, 0.1])], leftFoot: [box('shoes', [0, -0.01, 0.04], [0.12, 0.06, 0.2])],
  rightUpperLeg: [box('pants', [0, -0.135, 0], [0.11, 0.27, 0.11])], rightLowerLeg: [box('pants', [0, -0.135, 0], [0.1, 0.27, 0.1])], rightFoot: [box('shoes', [0, -0.01, 0.04], [0.12, 0.06, 0.2])]
};

// How an expression moves one vertex of a tagged face box: (expression, tag, dx, dy from the box centre, size) -> [x, y] offset.
function morph(name, tag, dx, dy, size) {
  const top = dy > 0, bottom = !top, inner = (tag === 'browL' && dx < 0) || (tag === 'browR' && dx > 0);
  const widen = k => [dx * (k - 1), 0];
  if (tag === 'mouth') {
    const open = { aa: 0.06, ih: 0.018, ou: 0.03, ee: 0.02, oh: 0.045, surprised: 0.04, happy: 0.012 }[name];
    const width = { ih: 1.3, ou: 0.55, ee: 1.6, oh: 0.8, happy: 1.5, sad: 0.8 }[name] ?? 1;
    if (open === undefined && width === 1) return [0, 0];
    return [widen(width)[0], bottom ? -(open ?? 0) : 0];
  }
  if (tag === 'eyeL' || tag === 'eyeR') {
    if (name === 'blink' && top) return [0, -size[1] * 0.92];
    if (name === 'happy' && bottom) return [0, size[1] * 0.6];
    if (name === 'surprised' && top) return [0, 0.02];
    if (name === 'angry' && top) return [0, -size[1] * 0.3];
    return [0, 0];
  }
  if (tag === 'browL' || tag === 'browR') {
    if (name === 'angry' && inner) return [0, -0.03];
    if (name === 'sad' && inner) return [0, 0.03];
    if (name === 'surprised') return [0, 0.035];
    return [0, 0];
  }
  return [0, 0];
}

// One box as 24 vertices (flat faces) and 36 indices, offset by `base`.
const FACES = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
function boxGeometry({ centre, size, tag }, base) {
  const positions = [], normals = [], indices = [], targets = EXPRESSIONS.map(() => []);
  for (const n of FACES) {
    const axis = n.findIndex(v => v !== 0), [u, v] = [0, 1, 2].filter(i => i !== axis);
    const start = positions.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0];
      p[axis] = n[axis] * size[axis] / 2; p[u] = a * size[u] / 2; p[v] = b * size[v] / 2;
      positions.push(centre[0] + p[0], centre[1] + p[1], centre[2] + p[2]);
      normals.push(...n);
      EXPRESSIONS.forEach((name, i) => { const [dx, dy] = tag ? morph(name, tag, p[0], p[1], size) : [0, 0]; targets[i].push(dx, dy, 0); });
    }
    // Counter-clockwise seen from outside.
    const ccw = (n[axis] > 0) === ((u + 1) % 3 === v);
    indices.push(...(ccw ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(i => base + start + i));
  }
  return { positions, normals, indices, targets };
}

// ---- GLB writer ----
function glb(json, chunks) {
  const pad4 = n => (n + 3) & ~3;
  let binLength = 0;
  const views = chunks.map(bytes => { const offset = binLength; binLength = pad4(binLength + bytes.byteLength); return offset; });
  json.buffers = [{ byteLength: binLength }];
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = pad4(jsonBytes.byteLength);
  const total = 12 + 8 + jsonLength + 8 + binLength;
  const out = new ArrayBuffer(total), view = new DataView(out), bytes = new Uint8Array(out);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true); view.setUint32(16, 0x4e4f534a, true);
  bytes.set(jsonBytes, 20); bytes.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLength);
  const bin = 20 + jsonLength;
  view.setUint32(bin, binLength, true); view.setUint32(bin + 4, 0x004e4942, true);
  chunks.forEach((chunk, i) => bytes.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), bin + 8 + views[i]));
  json.bufferViews.forEach((bufferView, i) => { bufferView.byteOffset = views[i]; });
  // The JSON was written before byte offsets were known; write it again (same length: offsets are fixed-width below).
  const again = new TextEncoder().encode(JSON.stringify(json));
  if (again.byteLength > jsonLength) throw new Error('GLB JSON grew');
  bytes.fill(0x20, 20, 20 + jsonLength); bytes.set(again, 20);
  return out;
}

const rgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const linear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export function makeStarterVrm() {
  const json = { asset: { version: '2.0', generator: 'Seeker Studio' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [],
    extensionsUsed: ['VRMC_vrm', 'VRMC_materials_mtoon'] };
  const chunks = [];
  const view = (typed, target) => { chunks.push(typed); json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: typed.byteLength, ...(target ? { target } : {}) }); return json.bufferViews.length - 1; };
  const accessor = (typed, type, componentType, extra = {}) => {
    json.accessors.push({ bufferView: view(typed, componentType === 5123 ? 34963 : 34962), componentType, count: typed.length / (type === 'VEC3' ? 3 : 1), type, ...extra });
    return json.accessors.length - 1;
  };
  const vec3 = values => {
    const typed = new Float32Array(values), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < typed.length; i++) { min[i % 3] = Math.min(min[i % 3], typed[i]); max[i % 3] = Math.max(max[i % 3], typed[i]); }
    return accessor(typed, 'VEC3', 5126, { min, max });
  };

  const materialIndex = {};
  for (const [name, hex] of Object.entries(C)) {
    const [r, g, b] = rgb(hex).map(linear);
    materialIndex[name] = json.materials.length;
    json.materials.push({
      name, pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], metallicFactor: 0, roughnessFactor: 1 },
      extensions: { VRMC_materials_mtoon: { specVersion: '1.0', shadeColorFactor: [r * 0.55, g * 0.5, b * 0.7], shadingShiftFactor: -0.05, shadingToonyFactor: 0.95,
        outlineWidthMode: 'worldCoordinates', outlineWidthFactor: name === 'eyes' || name === 'mouth' ? 0 : 0.006, outlineColorFactor: [0.04, 0.04, 0.09], outlineLightingMixFactor: 0 } }
    });
  }

  const boneNode = {};
  for (const [name, parent, translation] of BONES) {
    boneNode[name] = json.nodes.length;
    json.nodes.push({ name, translation });
    if (parent) (json.nodes[boneNode[parent]].children ??= []).push(boneNode[name]);
    else json.scenes[0].nodes.push(boneNode[name]);
  }

  let faceNode = null;
  for (const [bone, boxes] of Object.entries(PARTS)) {
    const isHead = bone === 'head';
    const byColour = new Map();
    for (const b of boxes) (byColour.get(b.colour) ?? byColour.set(b.colour, []).get(b.colour)).push(b);
    const primitives = [];
    for (const [colour, list] of byColour) {
      const geo = { positions: [], normals: [], indices: [], targets: EXPRESSIONS.map(() => []) };
      for (const b of list) {
        const g = boxGeometry(b, geo.positions.length / 3);
        geo.positions.push(...g.positions); geo.normals.push(...g.normals); geo.indices.push(...g.indices);
        g.targets.forEach((t, i) => geo.targets[i].push(...t));
      }
      const primitive = { attributes: { POSITION: vec3(geo.positions), NORMAL: vec3(geo.normals) }, indices: accessor(new Uint16Array(geo.indices), 'SCALAR', 5123), material: materialIndex[colour] };
      if (isHead) primitive.targets = geo.targets.map(t => ({ POSITION: vec3(t) }));
      primitives.push(primitive);
    }
    const mesh = { name: bone + '-mesh', primitives };
    if (isHead) { mesh.weights = EXPRESSIONS.map(() => 0); mesh.extras = { targetNames: EXPRESSIONS }; }
    json.meshes.push(mesh);
    const node = json.nodes.length;
    json.nodes.push({ name: bone + '-body', mesh: json.meshes.length - 1 });
    (json.nodes[boneNode[bone]].children ??= []).push(node);
    if (isHead) faceNode = node;
  }

  json.extensions = { VRMC_vrm: {
    specVersion: '1.0',
    meta: { name: STARTER_MODEL_NAME, version: '1', authors: ['Seeker Studio'], licenseUrl: 'https://vrm.dev/licenses/1.0/',
      avatarPermission: 'everyone', allowExcessivelyViolentUsage: false, allowExcessivelySexualUsage: false, commercialUsage: 'personalNonProfit',
      allowPoliticalOrReligiousUsage: false, allowAntisocialOrHateUsage: false, creditNotation: 'unnecessary', allowRedistribution: true, modification: 'allowModification' },
    humanoid: { humanBones: Object.fromEntries(BONES.map(([name]) => [name, { node: boneNode[name] }])) },
    expressions: { preset: Object.fromEntries(EXPRESSIONS.map((name, index) => [name, { morphTargetBinds: [{ node: faceNode, index, weight: 1 }], isBinary: false }])) }
  } };
  // Reserve fixed-width byte offsets so the JSON length does not change when they are filled in.
  json.bufferViews.forEach(bufferView => { bufferView.byteOffset = 99999999; });
  return glb(json, chunks);
}
