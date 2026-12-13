// Starter content: one Seeker character on a Magnara rooftop under the Pink Heart Moon.
// Built from simple shapes so there is something to animate on day one.

const SKIN = 0xf6d7c3, HAIR = 0x1a1a2e, COAT = 0x2b3a67, SLEEVE = 0x34477d, PANTS = 0x1c2240, EYE = 0x8f6bff;

const part = (id, parent, z, type, w, h, fill, pivot, rest, radius) => ({
  id, parent, z,
  shape: { type, w, h, fill, ...(radius ? { radius } : {}) },
  pivot: { x: pivot[0], y: pivot[1] },
  rest: { x: rest[0], y: rest[1], rotation: 0 }
});

export const starterRig = {
  id: 'seeker',
  name: 'Seeker',
  eyes: ['eyeL', 'eyeR'],
  parts: [
    part('torso', null, 0, 'rect', 56, 100, COAT, [28, 100], [0, 0], 14),
    part('legL', 'torso', -1, 'rect', 22, 110, PANTS, [11, 6], [-14, -4], 10),
    part('legR', 'torso', -1, 'rect', 22, 110, PANTS, [11, 6], [14, -4], 10),
    part('armL_upper', 'torso', -2, 'rect', 18, 58, SLEEVE, [9, 8], [-30, -88], 9),
    part('armL_lower', 'armL_upper', 0, 'rect', 16, 54, SLEEVE, [8, 6], [0, 50], 8),
    part('handL', 'armL_lower', 0, 'ellipse', 16, 16, SKIN, [8, 4], [0, 48]),
    part('head', 'torso', 1, 'ellipse', 66, 74, SKIN, [33, 70], [0, -96]),
    part('hairBack', 'head', -1, 'ellipse', 80, 84, HAIR, [40, 46], [0, -38]),
    part('hairFront', 'head', 1, 'rect', 70, 26, HAIR, [35, 13], [0, -58], 12),
    part('eyeL', 'head', 1, 'ellipse', 10, 14, EYE, [5, 7], [-13, -32]),
    part('eyeR', 'head', 1, 'ellipse', 10, 14, EYE, [5, 7], [13, -32]),
    part('mouth', 'head', 1, 'rect', 10, 3, 0x8a3b4a, [5, 1.5], [0, -14]),
    part('armR_upper', 'torso', 2, 'rect', 18, 58, SLEEVE, [9, 8], [30, -88], 9),
    part('armR_lower', 'armR_upper', 0, 'rect', 16, 54, SLEEVE, [8, 6], [0, 50], 8),
    part('handR', 'armR_lower', 0, 'ellipse', 16, 16, SKIN, [8, 4], [0, 48])
  ]
};

const pose = (head, armRu, armRl, armLu = -8) => ({
  x: 560, y: 540, scale: 1.4, flip: false,
  parts: { head, armR_upper: armRu, armR_lower: armRl, armL_upper: armLu, armL_lower: 0 }
});

export const starterShot = {
  id: 'shot-1',
  duration: 6,
  fps: 24,
  width: 1280,
  height: 720,
  background: 'rooftop-night',
  fx: [],
  cast: [{
    rigId: 'seeker',
    keys: [
      { t: 0, ease: 'linear', pose: pose(0, 10, 0) },
      { t: 1.2, ease: 'linear', pose: pose(0, 10, 0) },
      { t: 1.5, ease: 'snap', pose: pose(-14, 10, 0) },
      { t: 3, ease: 'easeInOut', pose: pose(-14, -155, -80) },
      { t: 4.2, ease: 'linear', pose: pose(-14, -155, -80) },
      { t: 5, ease: 'easeInOut', pose: pose(-6, 10, 0) },
      { t: 6, ease: 'linear', pose: pose(-6, 10, 0) }
    ]
  }],
  camera: [
    { t: 0, ease: 'linear', x: 640, y: 360, zoom: 1 },
    { t: 6, ease: 'easeInOut', x: 600, y: 380, zoom: 1.15 }
  ]
};

export const backgrounds = {
  'rooftop-night': {
    sky: [0x0b1030, 0x2a1650],
    moon: { x: 980, y: 170, r: 70, fill: 0xff7eb6 },
    rooftops: [
      { x: -40, y: 500, w: 260, h: 260, fill: 0x2c2948 },
      { x: 200, y: 450, w: 180, h: 300, fill: 0x35325a },
      { x: 360, y: 520, w: 240, h: 240, fill: 0x2c2948 },
      { x: 700, y: 470, w: 200, h: 290, fill: 0x35325a },
      { x: 880, y: 540, w: 260, h: 220, fill: 0x2c2948 },
      { x: 1120, y: 480, w: 220, h: 280, fill: 0x35325a },
      { x: -100, y: 680, w: 1480, h: 120, fill: 0xd9d2c5 }
    ]
  }
};

// The 3D starter: the built-in 3D character on the same rooftop, waving. Animated on twos, anime style.
const STAND3D = { 'leftUpperArm.z': -70, 'rightUpperArm.z': 70, 'leftLowerArm.z': -5, 'rightLowerArm.z': 5, 'head.z': 0 };
const pose3d = parts => ({ x: 640, y: 540, scale: 1, flip: false, parts: { ...STAND3D, ...parts } });
export const starter3dShot = {
  id: 'shot-3d-1',
  mode3d: true,
  onTwos: true,
  duration: 6,
  fps: 24,
  width: 1280,
  height: 720,
  background: 'rooftop-night',
  fx: [],
  cast: [{
    rigId: 'starter-3d',
    keys: [
      { t: 0, ease: 'linear', pose: pose3d({}) },
      { t: 1.5, ease: 'easeInOut', pose: pose3d({ 'rightUpperArm.z': -60, 'rightLowerArm.z': -30, 'head.z': 8 }) },
      { t: 2.25, ease: 'easeInOut', pose: pose3d({ 'rightUpperArm.z': -60, 'rightLowerArm.z': 20, 'head.z': 8 }) },
      { t: 3, ease: 'easeInOut', pose: pose3d({ 'rightUpperArm.z': -60, 'rightLowerArm.z': -30, 'head.z': 8 }) },
      { t: 4.5, ease: 'easeInOut', pose: pose3d({}) },
      { t: 6, ease: 'linear', pose: pose3d({}) }
    ]
  }],
  camera: starterShot.camera.map(key => ({ ...key }))
};
