import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PRESETS, REFERENCE, bendOf, clonePose, presetPose, reachHead, reachLimb, solve, type Chain } from './pose.ts';

const leg: Chain = { root: 'l_leg', hinge: 'l_knee', end: 'l_ankle' };
const arm: Chain = { root: 'r_arm', hinge: 'r_elbow', end: 'r_wrist' };

describe('pose maths', () => {
  it('rests exactly on the rest skeleton', () => {
    const s = solve(REFERENCE, { v: 2, d: {} });
    for (const k of Object.keys(REFERENCE) as (keyof typeof REFERENCE)[]) expect(s.p[k].distanceTo(REFERENCE[k])).toBeLessThan(1e-9);
  });
  it('sitting puts the knees forward at hip height with the shins down', () => {
    const s = solve(REFERENCE, presetPose('Sitting'));
    expect(s.p.l_knee.z).toBeGreaterThan(35);
    expect(Math.abs(s.p.l_knee.y - s.p.l_leg.y)).toBeLessThan(3);
    expect(s.p.l_ankle.y).toBeLessThan(s.p.l_knee.y - 35);
  });
  it('standing lowers both arms symmetrically', () => {
    const s = solve(REFERENCE, presetPose('Standing'));
    expect(s.p.l_wrist.y).toBeLessThan(95);
    expect(s.p.l_wrist.x).toBeCloseTo(-s.p.r_wrist.x, 6);
    expect(s.p.l_wrist.x).toBeLessThan(40);
  });
  it('bends a straight leg to reach a closer target', () => {
    const pose = presetPose('Standing');
    const s = solve(REFERENCE, pose);
    const target = s.p.l_leg.clone().lerp(s.p.l_ankle, 0.7);
    expect(reachLimb(REFERENCE, pose, leg, target)).toBeLessThan(0.5);
    expect(bendOf(REFERENCE, pose, 'l_knee')).toBeGreaterThan(40);
  });
  it('moves a hand to a reachable point, keeping the elbow in range', () => {
    const pose = presetPose('Standing');
    const target = new THREE.Vector3(-30, 125, 30);
    expect(reachLimb(REFERENCE, pose, arm, target)).toBeLessThan(0.5);
    const bend = bendOf(REFERENCE, pose, 'r_elbow');
    expect(bend).toBeGreaterThanOrEqual(0);
    expect(bend).toBeLessThanOrEqual(150.01);
  });
  it('stops at full extension for an unreachable target', () => {
    const pose = presetPose('Standing');
    reachLimb(REFERENCE, pose, arm, new THREE.Vector3(0, 150, 1000));
    expect(bendOf(REFERENCE, pose, 'r_elbow')).toBeCloseTo(0, 3);
  });
  it('turns the neck without swinging the shoulders', () => {
    const pose = presetPose('Standing'), before = solve(REFERENCE, pose);
    const turned = clonePose(pose);
    reachHead(REFERENCE, turned, new THREE.Vector3(0, 158, 15));
    const after = solve(REFERENCE, turned);
    expect(after.p.head.z).toBeGreaterThan(before.p.head.z + 2);
    expect(after.q.l_clav.angleTo(after.q.chest)).toBeLessThan(1e-4);
  });
  it('has every preset', () => {
    for (const name of Object.keys(PRESETS)) expect(() => solve(REFERENCE, presetPose(name))).not.toThrow();
  });
});
