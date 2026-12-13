// 3D character poses. A bone rotation is stored as flat parts named 'bone.axis' (degrees),
// so the timeline blends them exactly like 2D part rotations.
// Angles are for VRM normalized bones: the model faces +z, starts in a T-pose,
// left arm along +x. Negative z on the left upper arm lowers it; positive z lowers the right.

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'
];
export const AXES = ['x', 'y', 'z'];
export const partKey = (bone, axis) => `${bone}.${axis}`;

export function boneRotation(parts, bone) {
  const out = { x: 0, y: 0, z: 0 };
  for (const axis of AXES) out[axis] = Number(parts?.[partKey(bone, axis)]) || 0;
  return out;
}

const ARMS_DOWN = { 'leftUpperArm.z': -70, 'rightUpperArm.z': 70, 'leftLowerArm.z': -5, 'rightLowerArm.z': 5 };

export const POSES = {
  stand: { label: 'Stand', parts: { ...ARMS_DOWN, 'leftUpperLeg.x': 0, 'rightUpperLeg.x': 0, 'leftLowerLeg.x': 0, 'rightLowerLeg.x': 0, 'spine.x': 0, 'head.x': 0 } },
  walkA: { label: 'Walk 1', parts: { ...ARMS_DOWN, 'leftUpperArm.y': 25, 'rightUpperArm.y': 25,
    'leftUpperLeg.x': -25, 'leftLowerLeg.x': 10, 'rightUpperLeg.x': 20, 'rightLowerLeg.x': 25, 'spine.x': 3, 'head.x': 0 } },
  walkB: { label: 'Walk 2', parts: { ...ARMS_DOWN, 'leftUpperArm.y': -25, 'rightUpperArm.y': -25,
    'leftUpperLeg.x': 20, 'leftLowerLeg.x': 25, 'rightUpperLeg.x': -25, 'rightLowerLeg.x': 10, 'spine.x': 3, 'head.x': 0 } },
  run: { label: 'Run', parts: { 'leftUpperArm.z': -65, 'rightUpperArm.z': 65, 'leftUpperArm.y': 40, 'rightUpperArm.y': 40,
    'leftLowerArm.y': 80, 'rightLowerArm.y': -80, 'leftUpperLeg.x': -55, 'leftLowerLeg.x': 60, 'rightUpperLeg.x': 30, 'rightLowerLeg.x': 70,
    'spine.x': 15, 'head.x': -10 } },
  point: { label: 'Point', parts: { 'leftUpperArm.z': -70, 'leftLowerArm.z': -5, 'rightUpperArm.z': 5, 'rightUpperArm.y': -60,
    'rightLowerArm.z': 0, 'rightLowerArm.y': 0, 'head.y': -15, 'spine.x': 0 } },
  fight: { label: 'Fight', parts: { 'leftUpperArm.z': -60, 'rightUpperArm.z': 60, 'leftUpperArm.y': -50, 'rightUpperArm.y': 50,
    'leftLowerArm.y': -110, 'rightLowerArm.y': 110, 'leftUpperLeg.x': -20, 'leftLowerLeg.x': 25, 'rightUpperLeg.x': 15, 'rightLowerLeg.x': 20,
    'spine.x': 10, 'hips.y': 20, 'head.y': -15 } },
  sit: { label: 'Sit', parts: { ...ARMS_DOWN, 'leftUpperLeg.x': -90, 'rightUpperLeg.x': -90, 'leftLowerLeg.x': 90, 'rightLowerLeg.x': 90,
    'spine.x': 0, 'head.x': 5 } }
};

export const FACES = ['neutral', 'happy', 'angry', 'sad', 'surprised'];

// Rhubarb mouth shape -> VRM viseme expression (null = closed).
export const TALK_TO_VRM = { X: null, A: null, B: 'ih', C: 'ee', D: 'aa', E: 'oh', F: 'ou', G: 'ih', H: 'ee' };
