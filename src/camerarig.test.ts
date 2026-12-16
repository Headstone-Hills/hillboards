import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyRig, panDirection, panToward } from './camerarig.ts';
import { defaultCamera } from './store.ts';
import { fieldOfView, sensorById } from './lens.ts';

describe('camera rig', () => {
  it('pan 0 looks toward -z and 90 toward +x', () => {
    expect(panDirection(0)[1]).toBeCloseTo(-1);
    const d = panDirection(90);
    expect(d[0]).toBeCloseTo(1);
    expect(d[1]).toBeCloseTo(0);
  });
  it('panToward inverts panDirection', () => {
    for (const p of [0, 45, 90, 200, 315]) {
      const d = panDirection(p);
      expect(panToward([1, 1], [1 + d[0], 1 + d[1]])).toBeCloseTo(p, 5);
    }
  });
  it('the three.js camera looks along the pan direction and uses the real vertical FOV', () => {
    const cam = new THREE.PerspectiveCamera();
    const rig = { ...defaultCamera(), pan: 90, focal: 50, sensor: 'ff', aspect: '16:9' };
    applyRig(cam, rig);
    const look = cam.getWorldDirection(new THREE.Vector3());
    expect(look.x).toBeCloseTo(1);
    expect(look.z).toBeCloseTo(0);
    expect(cam.fov).toBeCloseTo(fieldOfView(50, sensorById('ff').width, 16 / 9).v, 6);
  });
  it('positive tilt looks up', () => {
    const cam = new THREE.PerspectiveCamera();
    applyRig(cam, { ...defaultCamera(), tilt: 20 });
    expect(cam.getWorldDirection(new THREE.Vector3()).y).toBeGreaterThan(0.3);
  });
});
