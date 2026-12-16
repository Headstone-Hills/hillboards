import { describe, expect, it } from 'vitest';
import { alignScan } from './scanalign.ts';

// a 4 x 3 room that was scanned turned 10 degrees, floor at 0.2 units
const tilt = (10 * Math.PI) / 180;
const c = ([x, z]: [number, number]): [number, number] => [x * Math.cos(tilt) - z * Math.sin(tilt), x * Math.sin(tilt) + z * Math.cos(tilt)];
const corners = ([[0.1, 0.2], [4.1, 0.2], [4.1, 3.2], [0.1, 3.2]] as [number, number][]).map(c);
const runs = corners.map((a, i) => ({ a, b: corners[(i + 1) % 4] }));
const still = { rotY: 0, offset: [0, 0, 0] as [number, number, number] };

describe('aligning a scan', () => {
  it('squares the walls to the grid and puts the floor at zero', () => {
    const got = alignScan(runs, 0.2, 2, still, 0.5);
    expect(got.rotY).toBeCloseTo(10, 1);
    expect(got.offset[1]).toBeCloseTo(-0.4);
    const t = (got.rotY * Math.PI) / 180;
    for (const [x, z] of corners) {
      const wx = (x * Math.cos(t) + z * Math.sin(t)) * 2 + got.offset[0], wz = (-x * Math.sin(t) + z * Math.cos(t)) * 2 + got.offset[2];
      // the near walls sit on grid lines; the far ones are a whole room size further on
      expect(Math.min(Math.abs(wx / 0.5 - Math.round(wx / 0.5)), 1)).toBeLessThan(0.02);
      expect(Math.min(Math.abs(wz / 0.5 - Math.round(wz / 0.5)), 1)).toBeLessThan(0.02);
    }
  });
  it('keeps the quarter turn the room already has', () => {
    expect(alignScan(runs, 0, 1, { ...still, rotY: 95 }, 0.5).rotY).toBeCloseTo(100, 1);
  });
  it('only levels the floor when there are no walls', () => {
    expect(alignScan([], 0.5, 2, { rotY: 33, offset: [1, 7, 2] }, 0.5)).toEqual({ rotY: 33, offset: [1, -1, 2] });
  });
});
