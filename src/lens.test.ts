import { describe, expect, it } from 'vitest';
import { ASPECTS, SENSORS, aspectRatio, fieldOfView, frameSize, sensorById } from './lens.ts';

describe('lens maths', () => {
  it('matches the textbook 50 mm on full frame (about 39.6° horizontal)', () => {
    const fov = fieldOfView(50, 36, 3 / 2);
    expect(fov.h).toBeCloseTo(39.6, 1);
    expect(fov.v).toBeCloseTo(27.0, 1);
  });
  it('gets narrower as focal length grows and wider on bigger sensors', () => {
    const r = aspectRatio('16:9');
    expect(fieldOfView(200, 35.6, r).h).toBeLessThan(fieldOfView(24, 35.6, r).h);
    expect(fieldOfView(35, 36.7, r).h).toBeGreaterThan(fieldOfView(35, 17.3, r).h);
  });
  it('crops height, not width, for wide aspects', () => {
    const f = frameSize(24.88, 2.39);
    expect(f.w).toBe(24.88);
    expect(f.h).toBeCloseTo(10.41, 2);
  });
  it('uses the long side vertically for portrait aspects', () => {
    const f = frameSize(35.6, 9 / 16);
    expect(f.h).toBe(35.6);
    expect(f.w).toBeCloseTo(20.03, 2);
  });
  it('iPhone 24 mm equivalent matches a 24 mm lens on 36 x 24 (same diagonal)', () => {
    const phone = sensorById('iphone');
    const diag = (w: number, h: number) => Math.hypot(w, h);
    expect(diag(phone.width, phone.height)).toBeCloseTo(diag(36, 24), 0);
    const f = frameSize(phone.width, 4 / 3);
    const phoneDiagFov = 2 * Math.atan(Math.hypot(f.w, f.h) / 2 / 24);
    const ffDiagFov = 2 * Math.atan(Math.hypot(36, 24) / 2 / 24);
    expect(phoneDiagFov).toBeCloseTo(ffDiagFov, 2);
    expect(phone.lenses?.map((l) => l.mm)).toEqual([13, 24, 48, 120]);
  });
  it('keeps sensor and aspect ids unique and resolvable', () => {
    expect(new Set(SENSORS.map((s) => s.id)).size).toBe(SENSORS.length);
    expect(new Set(ASPECTS.map((a) => a.id)).size).toBe(ASPECTS.length);
    expect(sensorById('nope').id).toBe(SENSORS[0].id);
  });
});
