import { describe, expect, it } from 'vitest';
import { snapPoint, snapToGrid } from './snap.ts';

describe('snap', () => {
  it('rounds to grid', () => {
    expect(snapToGrid(1.26, 0.5)).toBe(1.5);
    expect(snapToGrid(-0.2, 0.5)).toBeCloseTo(-0);
  });
  it('prefers a nearby wall endpoint over the grid', () => {
    const walls = [{ a: [1.1, 1.1] as [number, number], b: [3, 1.1] as [number, number] }];
    expect(snapPoint([1.2, 1.15], walls, 0.5)).toEqual([1.1, 1.1]);
  });
  it('falls back to grid when no endpoint is near', () => {
    expect(snapPoint([2.1, 2.9], [], 0.5)).toEqual([2, 3]);
  });
  it('returns raw point with grid snap off', () => {
    expect(snapPoint([2.1, 2.9], [], 0.5, 0.25, false)).toEqual([2.1, 2.9]);
  });
});
