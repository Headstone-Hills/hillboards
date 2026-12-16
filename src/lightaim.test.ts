import { describe, expect, it } from 'vitest';
import { aimAngles, aimPoint } from './lightaim.ts';

describe('aiming a light', () => {
  it('goes from angles to a floor point and back', () => {
    const p = aimPoint([1, 2], 3, 90, 45);
    expect(p[0]).toBeCloseTo(4); expect(p[1]).toBeCloseTo(2);
    expect(aimAngles([1, 2], 3, p).turn).toBeCloseTo(90);
    expect(aimAngles([1, 2], 3, p).tilt).toBeCloseTo(45);
  });
  it('remembers the direction when pointing straight down', () => {
    expect(aimAngles([0, 0], 3, aimPoint([0, 0], 3, 270, 90)).turn).toBeCloseTo(270);
  });
});
