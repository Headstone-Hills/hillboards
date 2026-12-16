import { describe, expect, it } from 'vitest';
import { turnAbout } from './turn.ts';

describe('turning about the middle', () => {
  it('keeps the middle where it was', () => {
    // middle is 1 m ahead (+z) of the position: after half a turn the position is on the other side of it
    const p = turnAbout([2, 3], [0, 1], 0, Math.PI);
    expect(p[0]).toBeCloseTo(2); expect(p[1]).toBeCloseTo(5);
  });
  it('matches the way three.js turns about the vertical', () => {
    const p = turnAbout([0, 0], [0, 1], 0, Math.PI / 2); // +z swings to +x
    expect(p[0]).toBeCloseTo(-1); expect(p[1]).toBeCloseTo(1);
  });
});
