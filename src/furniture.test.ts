import { describe, expect, it } from 'vitest';
import { ceilingY, snapBackToWall, wallMountPlacement } from './furniture.ts';

// A wall along x at z = 0, 0.2 m thick; the room is on the +z side.
const wall = { a: [-5, 0] as [number, number], b: [5, 0] as [number, number], thickness: 0.2 };

describe('furniture placement', () => {
  it('pushes a nearby floor piece flush against the wall and faces it away', () => {
    const r = snapBackToWall([1, 0.6], [2, 0.9, 0.9], [wall])!;
    expect(r.pos[0]).toBeCloseTo(1);
    expect(r.pos[1]).toBeCloseTo(0.1 + 0.45); // wall half thickness + half depth
    expect(r.rot).toBeCloseTo(0); // +z points into the room
  });
  it('faces the other way on the far side', () => {
    const r = snapBackToWall([0, -0.6], [1, 1, 0.5], [wall])!;
    expect(r.pos[1]).toBeCloseTo(-0.35);
    expect(Math.abs(r.rot)).toBeCloseTo(Math.PI);
  });
  it('leaves pieces in the middle of the room alone', () => {
    expect(snapBackToWall([0, 2.5], [1, 1, 0.5], [wall])).toBeNull();
  });
  it('mounts wall pieces on the face at the hit height, clamped to the wall', () => {
    const r = wallMountPlacement([2, 1.5, 0.1], [0, 1], [0.6, 0.4, 0.03], 2.8);
    expect(r.y).toBeCloseTo(1.3);
    expect(r.pos[1]).toBeCloseTo(0.115);
    expect(wallMountPlacement([2, 9, 0.1], [0, 1], [0.6, 0.4, 0.03], 2.8).y).toBeCloseTo(2.4);
  });
  it('hangs ceiling pieces from the top', () => {
    expect(ceilingY(2.8, [0.5, 0.3, 0.5])).toBeCloseTo(2.5);
  });
});
