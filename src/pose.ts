/**
 * Pose maths for the cast, independent of any model file.
 *
 * A pose is a rotation per joint, written in the figure's own axes as they are at rest
 * (x = the figure's left, y = up, z = forward), relative to the parent joint. That makes a
 * pose transfer between characters that share a skeleton layout and rest pose.
 *   world(j) = world(parent) · delta(j)        position(j) = position(parent) + world(parent) · (rest(j) − rest(parent))
 */
import * as THREE from 'three';

export const JOINT_PARENT = {
  root: null, pelvis: 'root', spine: 'pelvis', torso: 'spine', chest: 'torso', neck: 'chest', head: 'neck',
  l_clav: 'neck', l_arm: 'l_clav', l_elbow: 'l_arm', l_wrist: 'l_elbow',
  r_clav: 'neck', r_arm: 'r_clav', r_elbow: 'r_arm', r_wrist: 'r_elbow',
  l_leg: 'spine', l_knee: 'l_leg', l_ankle: 'l_knee',
  r_leg: 'spine', r_knee: 'r_leg', r_ankle: 'r_knee',
} as const;
export type JointKey = keyof typeof JOINT_PARENT;
export const JOINT_KEYS = Object.keys(JOINT_PARENT) as JointKey[]; // parents come before children

export type Quat = [number, number, number, number];
export interface Pose { v: 2; d: Partial<Record<JointKey, Quat>>; /** hips shift, as a fraction of hip height */ offset?: [number, number, number] }
export const isPose = (p: unknown): p is Pose => !!p && (p as Pose).v === 2;

/** Rest joint positions of a skeleton, in any length unit, feet at y = 0. */
export type Rest = Record<JointKey, THREE.Vector3>;

/** Joint positions of a typical adult (cm), used to choose hinge axes for presets and in tests. */
export const REFERENCE: Rest = (() => {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const side = (s: 1 | -1, p: 'l' | 'r') => ({
    [`${p}_clav`]: v(7 * s, 146, -2), [`${p}_arm`]: v(21 * s, 143, -3), [`${p}_elbow`]: v(42 * s, 123, -2), [`${p}_wrist`]: v(59 * s, 105, 8),
    [`${p}_leg`]: v(9 * s, 90, 0), [`${p}_knee`]: v(11 * s, 50, 2), [`${p}_ankle`]: v(12 * s, 10, -1),
  });
  return { root: v(0, 90, 0), pelvis: v(0, 90, 0), spine: v(0, 102, 0), torso: v(0, 117, -1), chest: v(0, 132, -2), neck: v(0, 152, -1), head: v(0, 159, 1), ...side(1, 'l'), ...side(-1, 'r') } as Rest;
})();

export const isHinge = (k: JointKey) => k.endsWith('_elbow') || k.endsWith('_knee');
/** The axis an elbow or knee bends about: elbows swing the hand forward, knees swing the foot back. */
export function hingeAxis(rest: Rest, k: JointKey): THREE.Vector3 {
  const s = k.slice(0, 2);
  const elbow = k.endsWith('_elbow');
  const end = rest[`${s}${elbow ? 'wrist' : 'ankle'}` as JointKey];
  return end.clone().sub(rest[k]).cross(new THREE.Vector3(0, 0, elbow ? 1 : -1)).normalize();
}

const Q = new THREE.Quaternion();
export function delta(pose: Pose, k: JointKey): THREE.Quaternion {
  const q = pose.d[k];
  return q ? new THREE.Quaternion(...q) : new THREE.Quaternion();
}
/** The delta actually applied: the shoulders ignore neck turns (they hang off the neck bone in the rig). */
export function effectiveDelta(pose: Pose, k: JointKey): THREE.Quaternion {
  const d = delta(pose, k);
  return k === 'l_clav' || k === 'r_clav' ? delta(pose, 'neck').invert().multiply(d) : d;
}
export function setDelta(pose: Pose, k: JointKey, q: THREE.Quaternion) {
  if (Math.abs(q.w) > 0.999999) delete pose.d[k];
  else pose.d[k] = [q.x, q.y, q.z, q.w];
}
export const clonePose = (p: Pose): Pose => JSON.parse(JSON.stringify(p)) as Pose;

export interface Solved { q: Record<JointKey, THREE.Quaternion>; p: Record<JointKey, THREE.Vector3> }
/** Forward kinematics. */
export function solve(rest: Rest, pose: Pose): Solved {
  const q = {} as Solved['q'], p = {} as Solved['p'];
  const hip = rest.root.y;
  for (const k of JOINT_KEYS) {
    const par = JOINT_PARENT[k] as JointKey | null;
    if (!par) {
      p[k] = rest[k].clone().add(new THREE.Vector3(...(pose.offset ?? [0, 0, 0])).multiplyScalar(hip));
      q[k] = effectiveDelta(pose, k);
    } else {
      p[k] = rest[k].clone().sub(rest[par]).applyQuaternion(q[par]).add(p[par]);
      q[k] = q[par].clone().multiply(effectiveDelta(pose, k));
    }
  }
  return { q, p };
}

export const bendOf = (rest: Rest, pose: Pose, k: JointKey) => {
  const d = delta(pose, k), a = hingeAxis(rest, k);
  return THREE.MathUtils.radToDeg(2 * Math.atan2(d.x * a.x + d.y * a.y + d.z * a.z, d.w));
};
export const setBend = (rest: Rest, pose: Pose, k: JointKey, deg: number) =>
  setDelta(pose, k, Q.setFromAxisAngle(hingeAxis(rest, k), THREE.MathUtils.degToRad(deg)));

const MAX_BEND = 150;
/** Rotate joint `k` by the world rotation `r` (about its own position). */
function turn(s: Solved, pose: Pose, k: JointKey, r: THREE.Quaternion) {
  const par = JOINT_PARENT[k] as JointKey;
  const world = r.clone().multiply(s.q[k]);
  setDelta(pose, k, s.q[par].clone().invert().multiply(world));
}

export interface Chain { root: JointKey; hinge: JointKey; end: JointKey }
/** Two-bone IK: bend the elbow/knee to the right reach, then aim the shoulder/hip. Returns the remaining distance. */
export function reachLimb(rest: Rest, pose: Pose, c: Chain, target: THREE.Vector3): number {
  const distAt = (deg: number) => { setBend(rest, pose, c.hinge, deg); const s = solve(rest, pose); return s.p[c.end].distanceTo(s.p[c.root]); };
  const start = solve(rest, pose);
  const want = start.p[c.root].distanceTo(target);
  let lo = 0, hi = MAX_BEND;
  if (want >= distAt(0)) hi = 0;
  else if (want <= distAt(MAX_BEND)) lo = MAX_BEND;
  else for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (distAt(mid) > want) lo = mid; else hi = mid; }
  setBend(rest, pose, c.hinge, (lo + hi) / 2);
  const s = solve(rest, pose);
  const from = s.p[c.end].clone().sub(s.p[c.root]).normalize(), to = target.clone().sub(s.p[c.root]).normalize();
  turn(s, pose, c.root, new THREE.Quaternion().setFromUnitVectors(from, to));
  return solve(rest, pose).p[c.end].distanceTo(target);
}

/** Cyclic coordinate descent for the head: neck and torso, each with a limit in degrees. */
export function reachHead(rest: Rest, pose: Pose, target: THREE.Vector3, iterations = 10) {
  const links: [JointKey, number][] = [['neck', 45], ['torso', 60]];
  for (let it = 0; it < iterations; it++) for (const [k, limit] of links) {
    const s = solve(rest, pose);
    const from = s.p.head.clone().sub(s.p[k]).normalize(), to = target.clone().sub(s.p[k]).normalize();
    turn(s, pose, k, new THREE.Quaternion().setFromUnitVectors(from, to));
    const d = delta(pose, k);
    const angle = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(d.w))));
    if (angle > limit) setDelta(pose, k, new THREE.Quaternion().slerp(d, limit / angle));
  }
}

// ---------- Presets ----------
type Turn = ['x' | 'y' | 'z', number];
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function build(turns: Partial<Record<JointKey, Turn[]>>, bends: Partial<Record<JointKey, number>> = {}): Pose {
  const pose: Pose = { v: 2, d: {} };
  for (const k of Object.keys(turns) as JointKey[]) {
    const q = new THREE.Quaternion();
    for (const [axis, deg] of turns[k]!) q.multiply(new THREE.Quaternion().setFromAxisAngle(AXES[axis], THREE.MathUtils.degToRad(deg)));
    setDelta(pose, k, q);
  }
  for (const k of Object.keys(bends) as JointKey[]) setBend(REFERENCE, pose, k, bends[k]!);
  return pose;
}
// The rest pose holds the arms out at about 45°; "down" lowers them to the sides.
const DOWN = 36;
/** Arm lowered, then swung about the shoulder (negative = forward). */
const arm = (side: 1 | -1, swing = 0, lower = DOWN): Turn[] => [['x', swing], ['z', -side * lower]];

export const PRESETS: Record<string, () => Pose> = {
  Standing: () => build({ l_arm: arm(1), r_arm: arm(-1) }, { l_elbow: 8, r_elbow: 8 }),
  Sitting: () => build({ l_leg: [['x', -90]], r_leg: [['x', -90]], l_arm: arm(1, -20), r_arm: arm(-1, -20) }, { l_knee: 90, r_knee: 90, l_elbow: 40, r_elbow: 40 }),
  Walking: () => build({ l_leg: [['x', -22]], r_leg: [['x', 18]], l_arm: arm(1, 20), r_arm: arm(-1, -20) }, { l_knee: 8, r_knee: 30, l_elbow: 15, r_elbow: 25 }),
  Running: () => build({ torso: [['x', 12]], l_leg: [['x', -65]], r_leg: [['x', 35]], l_arm: arm(1, 45), r_arm: arm(-1, -45) }, { l_knee: 70, r_knee: 110, l_elbow: 90, r_elbow: 90 }),
  Crouching: () => build({ torso: [['x', 22]], l_leg: [['x', -105]], r_leg: [['x', -105]], l_ankle: [['x', -30]], r_ankle: [['x', -30]], l_arm: arm(1, -40), r_arm: arm(-1, -40) }, { l_knee: 135, r_knee: 135, l_elbow: 30, r_elbow: 30 }),
  'Lying down': () => build({ root: [['x', -90]], l_arm: arm(1), r_arm: arm(-1) }),
  'Arms raised': () => build({ l_arm: [['z', 120]], r_arm: [['z', -120]] }),
  Leaning: () => build({ torso: [['z', 10]], l_arm: arm(1, 0, 20), r_arm: arm(-1, -10) }, { r_elbow: 80 }),
};
export const presetPose = (name: string): Pose => (PRESETS[name] ?? PRESETS.Standing)();
