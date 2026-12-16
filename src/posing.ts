import * as THREE from 'three';
import type { FigureView } from './figures.ts';
import { bendOf, clonePose, delta, isHinge, reachHead, reachLimb, setBend, setDelta, solve, type Chain, type JointKey, type Pose } from './pose.ts';

/** Drag-to-pose: coloured handles on hands, feet, head and hips. The maths lives in pose.ts. */
interface HandleDef { key: string; effector: JointKey; chain?: Chain; color: number }
const limb = (s: 'l' | 'r', arm: boolean): Chain => (arm ? { root: `${s}_arm`, hinge: `${s}_elbow`, end: `${s}_wrist` } : { root: `${s}_leg`, hinge: `${s}_knee`, end: `${s}_ankle` });
const HANDLES: HandleDef[] = [
  { key: 'l_hand', effector: 'l_wrist', chain: limb('l', true), color: 0xff9f43 },
  { key: 'r_hand', effector: 'r_wrist', chain: limb('r', true), color: 0xff9f43 },
  { key: 'l_foot', effector: 'l_ankle', chain: limb('l', false), color: 0x2ecc71 },
  { key: 'r_foot', effector: 'r_ankle', chain: limb('r', false), color: 0x2ecc71 },
  { key: 'head', effector: 'head', color: 0x5b8ff0 },
  { key: 'pelvis', effector: 'root', color: 0xb36bff },
];

/** Handle spheres for the selected figure, and the drag state machine. */
export class PoseHandles {
  readonly group = new THREE.Group();
  private view: FigureView | null = null;
  private spheres = new Map<string, THREE.Mesh>();
  private plane = new THREE.Plane();
  private dragKey: string | null = null;
  private grabOffset = new THREE.Vector3();
  private planted: { chain: Chain; at: THREE.Vector3; rot: THREE.Quaternion }[] = [];

  constructor() {
    const geo = new THREE.SphereGeometry(globalThis.matchMedia?.('(pointer: coarse)').matches ? 0.075 : 0.045, 16, 12);
    for (const h of HANDLES) {
      const mat = new THREE.MeshBasicMaterial({ color: h.color, depthTest: false, transparent: true, opacity: 0.9 });
      const s = new THREE.Mesh(geo, mat);
      s.renderOrder = 999;
      s.userData.handle = h.key;
      this.spheres.set(h.key, s);
      this.group.add(s);
    }
    this.group.visible = false;
  }

  attach(view: FigureView | null) {
    this.view = view;
    this.group.visible = !!view;
    this.update();
  }

  get attached() { return this.view; }
  get dragging() { return this.dragKey !== null; }

  /** Follow the joints (call every frame). */
  update() {
    if (!this.view) return;
    for (const h of HANDLES) this.view.joint(h.effector, this.spheres.get(h.key)!.position);
  }

  pick(ray: THREE.Raycaster): string | null {
    if (!this.view) return null;
    const hit = ray.intersectObjects([...this.spheres.values()], false)[0];
    return (hit?.object.userData.handle as string) ?? null;
  }

  beginDrag(key: string, ray: THREE.Raycaster, camera: THREE.Camera) {
    if (!this.view) return;
    const def = HANDLES.find((h) => h.key === key)!;
    const start = this.view.joint(def.effector);
    // Drag on a plane facing the camera through the handle.
    this.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), start);
    const hit = ray.ray.intersectPlane(this.plane, new THREE.Vector3()) ?? start.clone();
    this.grabOffset.subVectors(start, hit);
    this.dragKey = key;
    this.planted = [];
    if (key === 'pelvis') {
      // Keep both feet where they are while the hips move.
      const s = solve(this.view.rest, this.view.pose);
      for (const side of ['l', 'r'] as const) {
        const chain = limb(side, false);
        this.planted.push({ chain, at: s.p[chain.end], rot: s.q[chain.end] });
      }
    }
  }

  /**
   * Move the dragged handle. `surface` is an optional world point on a prop or the
   * floor under the cursor: hands and feet land on it when it is within reach, so a
   * hand dragged over a table rests on the tabletop.
   */
  drag(ray: THREE.Raycaster, surface?: THREE.Vector3 | null) {
    const view = this.view;
    if (!view || !this.dragKey) return;
    const def = HANDLES.find((h) => h.key === this.dragKey)!;
    let targetWorld: THREE.Vector3 | null = null;
    if (surface && def.chain && view.joint(def.chain.root).distanceTo(surface) <= this.reach(def.chain) * 1.05) targetWorld = surface.clone();
    if (!targetWorld) {
      const hit = ray.ray.intersectPlane(this.plane, new THREE.Vector3());
      if (!hit) return;
      targetWorld = hit.add(this.grabOffset);
    }
    const target = view.body.worldToLocal(targetWorld.clone());
    const { rest, pose } = view;
    if (def.chain) reachLimb(rest, pose, def.chain, target);
    else if (def.key === 'head') reachHead(rest, pose, target);
    else {
      pose.offset = target.clone().sub(rest.root).divideScalar(rest.root.y).toArray();
      for (const p of this.planted) {
        reachLimb(rest, pose, p.chain, p.at);
        // Keep the foot's angle to the floor as it was when the drag began.
        setDelta(pose, p.chain.end, solve(rest, pose).q[p.chain.hinge].clone().invert().multiply(p.rot));
      }
    }
    view.refresh();
    this.update();
  }

  /** Straight-limb length, in world metres. */
  private reach(c: Chain): number {
    const v = this.view!;
    const mid = v.joint(c.hinge);
    return v.joint(c.root).distanceTo(mid) + mid.distanceTo(v.joint(c.end));
  }

  /** Finish the drag; returns the figure's new pose. */
  endDrag(): Pose | null {
    if (!this.view || !this.dragKey) return null;
    this.dragKey = null;
    return clonePose(this.view.pose);
  }
}

/** Joints exposed to the per-joint sliders (the fallback when dragging is not enough). */
export const JOINTS: { key: JointKey; label: string }[] = [
  { key: 'root', label: 'Whole body' }, { key: 'torso', label: 'Torso' }, { key: 'neck', label: 'Neck' }, { key: 'head', label: 'Head' },
  { key: 'l_arm', label: 'L shoulder' }, { key: 'l_elbow', label: 'L elbow' }, { key: 'l_wrist', label: 'L wrist' },
  { key: 'r_arm', label: 'R shoulder' }, { key: 'r_elbow', label: 'R elbow' }, { key: 'r_wrist', label: 'R wrist' },
  { key: 'l_leg', label: 'L hip' }, { key: 'l_knee', label: 'L knee' }, { key: 'l_ankle', label: 'L ankle' },
  { key: 'r_leg', label: 'R hip' }, { key: 'r_knee', label: 'R knee' }, { key: 'r_ankle', label: 'R ankle' },
];
/** A clicked surface may belong to a joint without a slider (pelvis, chest…): pick the nearest one that has one. */
export const sliderJointFor = (k: JointKey): JointKey =>
  JOINTS.some((j) => j.key === k) ? k : k === 'chest' || k === 'spine' ? 'torso' : k.endsWith('_clav') ? (`${k.slice(0, 1)}_arm` as JointKey) : 'root';

/** Slider values for a joint, in degrees: one "bend" for elbows and knees, else three axes. */
export function jointAngles(view: FigureView, k: JointKey): { name: string; value: number }[] {
  if (isHinge(k)) return [{ name: 'Bend', value: bendOf(view.rest, view.pose, k) }];
  const e = new THREE.Euler().setFromQuaternion(delta(view.pose, k), 'XYZ');
  return [['Forward', e.x], ['Turn', e.y], ['Side', e.z]].map(([name, v]) => ({ name: name as string, value: THREE.MathUtils.radToDeg(v as number) }));
}
export function setJointAngles(view: FigureView, k: JointKey, values: number[]) {
  if (isHinge(k)) setBend(view.rest, view.pose, k, values[0]);
  else {
    const [x, y, z] = values.map((v) => THREE.MathUtils.degToRad(v));
    setDelta(view.pose, k, new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')));
  }
  view.refresh();
}
