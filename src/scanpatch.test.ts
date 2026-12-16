import { describe, expect, it } from 'vitest';
import { footprint, medianColour } from './scanpatch.ts';

describe('patching a scanned room', () => {
  it('closes the corners of walls that stop short of each other', () => {
    const f = footprint([
      { a: [-1.5, -2], b: [1.5, -2], outward: [0, -1] },
      { a: [2, -1], b: [2, 1.4], outward: [1, 0] },
      { a: [1.8, 2], b: [-1.7, 2], outward: [0, 1] },
      { a: [-2, 1.5], b: [-2, -1.5], outward: [-1, 0] },
    ]);
    expect(f.floor.map((p) => p.map(Math.round))).toHaveLength(4);
    for (const [x, z] of f.floor) { expect(Math.abs(x)).toBeCloseTo(2); expect(Math.abs(z)).toBeCloseTo(2); }
    expect(f.walls[0]).toEqual([[-2, -2], [2, -2]]);
  });
  it('stops at the corner when a wall carries on through a doorway', () => {
    const f = footprint([
      { a: [-2, -2], b: [2, -2], outward: [0, -1] },
      { a: [2, -5], b: [2, 2], outward: [1, 0] },
      { a: [2, 2], b: [-2, 2], outward: [0, 1] },
      { a: [-2, 2], b: [-2, -2], outward: [-1, 0] },
    ]);
    expect(f.walls[1]).toEqual([[2, -2], [2, 2]]);
    expect(Math.min(...f.floor.map((p) => p[1]))).toBeCloseTo(-2);
  });
  it('takes the middle colour, ignoring strays', () => {
    expect(medianColour([[10, 10, 10], [12, 11, 10], [250, 0, 0]])).toEqual([12, 10, 10]);
  });
});
