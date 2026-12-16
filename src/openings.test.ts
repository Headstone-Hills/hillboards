import { describe, expect, it } from 'vitest';
import { clampT, nearestWall, overlaps } from './openings.ts';
import type { Opening, Wall } from './store.ts';

const wall: Wall = { id: 'w', a: [0, 0], b: [4, 0], height: 2.8, thickness: 0.15 };

describe('openings', () => {
  it('finds the nearest wall and position along it', () => {
    const h = nearestWall([1.5, 0.3], [wall])!;
    expect(h.t).toBeCloseTo(1.5);
    expect(h.dist).toBeCloseTo(0.3);
  });
  it('ignores walls that are too far', () => {
    expect(nearestWall([1, 3], [wall])).toBeNull();
  });
  it('clamps an opening inside the wall', () => {
    expect(clampT(0, 1, 4)).toBeCloseTo(0.55);
    expect(clampT(10, 1, 4)).toBeCloseTo(3.45);
    expect(clampT(1, 5, 4)).toBeNull();
  });
  it('detects overlapping openings', () => {
    const o: Opening = { id: 'o', wallId: 'w', t: 2, width: 1, height: 2, sill: 0, kind: 'door' };
    expect(overlaps(2.5, 1, 'w', [o])).toBe(true);
    expect(overlaps(3.2, 1, 'w', [o])).toBe(false);
    expect(overlaps(2.5, 1, 'w', [o], 'o')).toBe(false);
  });
});
