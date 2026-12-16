import { describe, expect, it } from 'vitest';
import { guessScanScale, rescaleToLength, scanFormatOf } from './scan.ts';

describe('scan units', () => {
  it('treats room-sized numbers as metres, hundreds as cm, thousands as mm', () => {
    expect(guessScanScale(6.2)).toBe(1);
    expect(guessScanScale(12)).toBe(1);
    expect(guessScanScale(620)).toBe(0.01);
    expect(guessScanScale(6200)).toBe(0.001);
  });
  it('rescales so the longest side matches a tape measure', () => {
    expect(rescaleToLength(1, 6, 5)).toBeCloseTo(5 / 6, 9);
    expect(rescaleToLength(0.01, 3, 6)).toBeCloseTo(0.02, 9);
  });
});

describe('scan formats', () => {
  it('chooses the importer from the file extension', () => {
    expect(scanFormatOf('Room.USDZ')).toBe('usdz');
    expect(scanFormatOf('a.usdc')).toBe('usdz');
    expect(scanFormatOf('room.obj')).toBe('obj');
    expect(scanFormatOf('Scaniverse 2026.glb')).toBe('glb');
    expect(scanFormatOf('scene.gltf')).toBe('glb');
  });
});
