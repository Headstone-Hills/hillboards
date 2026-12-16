import * as THREE from 'three';
import type { CameraRig } from './store.ts';
import { aspectRatio, fieldOfView, sensorById } from './lens.ts';

const RAD = Math.PI / 180;

/** Unit direction on the floor plane the camera pans toward (0 = -z, clockwise from above). */
export const panDirection = (panDeg: number): [number, number] => [Math.sin(panDeg * RAD), -Math.cos(panDeg * RAD)];

/** Pan (degrees, 0-360) that points from `from` toward `to` on the floor plane. */
export function panToward(from: [number, number], to: [number, number]): number {
  const deg = Math.atan2(to[0] - from[0], -(to[1] - from[1])) / RAD;
  return (deg + 360) % 360;
}

/** Apply a rig to a three.js perspective camera: position, orientation and real lens field of view. */
export function applyRig(cam: THREE.PerspectiveCamera, rig: CameraRig, aspectOverride?: number) {
  const ratio = aspectOverride ?? aspectRatio(rig.aspect);
  const { v } = fieldOfView(rig.focal, sensorById(rig.sensor).width, ratio);
  cam.fov = v;
  cam.aspect = ratio;
  cam.near = 0.05;
  cam.far = 200;
  cam.position.set(rig.pos[0], rig.height, rig.pos[1]);
  cam.rotation.set(rig.tilt * RAD, -rig.pan * RAD, -rig.roll * RAD, 'YXZ');
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
}

/** Scene marker for the camera: a small body, the view cone, and an aim handle on the optical axis. */
export class RigMarker extends THREE.Group {
  static readonly CONE = 2.5;

  update(rig: CameraRig) {
    for (const c of [...this.children]) {
      this.remove(c);
      c.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); });
    }
    const fov = fieldOfView(rig.focal, sensorById(rig.sensor).width, aspectRatio(rig.aspect));
    const D = RigMarker.CONE;
    const hx = D * Math.tan((fov.h / 2) * RAD), hy = D * Math.tan((fov.v / 2) * RAD);
    const corners = [[-hx, hy], [hx, hy], [hx, -hy], [-hx, -hy]].map(([x, y]) => new THREE.Vector3(x, y, -D));
    const o = new THREE.Vector3();
    const pts: THREE.Vector3[] = [];
    for (const c of corners) pts.push(o, c);
    for (let i = 0; i < 4; i++) pts.push(corners[i], corners[(i + 1) % 4]);
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffc83d }));
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.26), new THREE.MeshBasicMaterial({ color: 0xffc83d }));
    body.position.z = 0.1;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 14).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    lens.position.z = -0.08;
    const aim = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc83d, depthTest: false }));
    aim.position.z = -D;
    aim.renderOrder = 998;
    this.add(lines, body, lens, aim);
    this.position.set(rig.pos[0], rig.height, rig.pos[1]);
    this.rotation.set(rig.tilt * RAD, -rig.pan * RAD, -rig.roll * RAD, 'YXZ');
    this.updateMatrixWorld(true);
  }
}
