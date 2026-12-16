import { describe, expect, it } from 'vitest';
import { circleOfConfusionMm, defaultLook, exposureGain, filterTint, kelvinToRgb, stopsFromReference } from './look.ts';

describe('exposure', () => {
  it('is neutral at the reference setting', () => {
    expect(exposureGain(defaultLook())).toBeCloseTo(1, 6);
  });
  it('changes by one stop per aperture, shutter, ISO and ND step', () => {
    const base = defaultLook();
    expect(stopsFromReference({ ...base, iso: 1600 })).toBeCloseTo(1, 6);
    expect(stopsFromReference({ ...base, shutter: 100 })).toBeCloseTo(-1, 6);
    expect(stopsFromReference({ ...base, aperture: 2.8 })).toBeCloseTo(1, 1);
    expect(stopsFromReference({ ...base, nd: 2 })).toBeCloseTo(-2, 6);
  });
});

describe('colour temperature', () => {
  it('is near white at daylight and warm below it', () => {
    const [r, g, b] = kelvinToRgb(6500);
    expect(Math.min(r, g, b)).toBeGreaterThan(0.95);
    const warm = kelvinToRgb(2700);
    expect(warm[0]).toBeGreaterThan(warm[2] + 0.4);
  });
  it('is cool (blue over red) above daylight', () => {
    const cool = kelvinToRgb(10000);
    expect(cool[2]).toBeGreaterThan(cool[0]);
  });
});

describe('filters', () => {
  it('warm lifts red and cuts blue, scaled by strength', () => {
    expect(filterTint('warm', 1)[0]).toBeGreaterThan(1);
    expect(filterTint('warm', 1)[2]).toBeLessThan(1);
    expect(filterTint('warm', 0)).toEqual([1, 1, 1]);
    expect(filterTint('none', 1)).toEqual([1, 1, 1]);
  });
});

describe('depth of field', () => {
  it('has no blur at the focus distance and more away from it', () => {
    expect(circleOfConfusionMm(50, 2, 3, 3)).toBeCloseTo(0, 9);
    expect(circleOfConfusionMm(50, 2, 3, 6)).toBeGreaterThan(circleOfConfusionMm(50, 2, 3, 4));
  });
  it('blurs less at smaller apertures and more at longer focal lengths', () => {
    expect(circleOfConfusionMm(50, 8, 3, 8)).toBeLessThan(circleOfConfusionMm(50, 2, 3, 8));
    expect(circleOfConfusionMm(135, 2.8, 3, 8)).toBeGreaterThan(circleOfConfusionMm(35, 2.8, 3, 8));
  });
  it('matches the textbook value: 50 mm f/2, focus 3 m, background at infinity ≈ 0.43 mm', () => {
    expect(circleOfConfusionMm(50, 2, 3, 1e6)).toBeCloseTo(0.4237, 3);
  });
});
