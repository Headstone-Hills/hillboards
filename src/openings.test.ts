import { describe, expect, it } from 'vitest';
import { clampT, nearestWall, overlaps } from './openings.ts';
import { fitOpening } from './openings.ts';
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

describe('resizing a door or window', () => {
  const win = { id: 'a', wallId: 'w', kind: 'window' as const, t: 2, width: 1, height: 1, sill: 1 };
  const next = { ...win, id: 'b', t: 3.5 };
  it('stops at the wall ends and at a neighbour', () => {
    const wide = fitOpening(win, { width: 10 }, 5, 2.5, [win, next]);
    expect(wide.width).toBeCloseTo(2.95); // from 5 cm in, up to the neighbour's edge at 3 m
    expect(wide.t + wide.width / 2).toBeCloseTo(3);
  });
  it('cannot slide past a neighbour', () => {
    expect(fitOpening(win, { t: 4.5 }, 5, 2.5, [win, next]).t).toBeCloseTo(2.5);
  });
  it('stays under the top of the wall', () => {
    const tall = fitOpening(win, { height: 2 }, 5, 2.5, [win]);
    expect(tall.height).toBeCloseTo(2); expect(tall.sill).toBeCloseTo(0.48);
    expect(fitOpening(win, { sill: 9 }, 5, 2.5, [win]).sill).toBeCloseTo(1.48);
  });
});
