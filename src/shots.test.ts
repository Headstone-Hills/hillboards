import { describe, expect, it } from 'vitest';
import { crc32, duplicateShot, moveItem, shotFileName, shotListCsv, zipStore } from './shots.ts';
import { defaultCamera, type Shot } from './store.ts';

const shot = (id: string, name: string, note = ''): Shot => ({ id, name, note, camera: { ...defaultCamera(), focal: 50 }, figures: [], thumb: '' });

describe('shots', () => {
  it('numbers and slugs file names', () => {
    expect(shotFileName(shot('a', 'Kitchen: Wide!'), 0)).toBe('shot-01-kitchen-wide.png');
    expect(shotFileName(shot('a', '  '), 11)).toBe('shot-12.png');
  });
  it('reorders without mutating', () => {
    const a = [1, 2, 3, 4];
    expect(moveItem(a, 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveItem(a, 3, 0)).toEqual([4, 1, 2, 3]);
    expect(a).toEqual([1, 2, 3, 4]);
    expect(moveItem(a, 0, 9)).toBe(a);
  });
  it('duplicates after the original with an independent copy', () => {
    const list = [shot('a', 'A'), shot('b', 'B')];
    const out = duplicateShot(list, 'a', 'c');
    expect(out.map((s) => s.id)).toEqual(['a', 'c', 'b']);
    expect(out[1].name).toBe('A copy');
    out[1].camera.focal = 85;
    expect(out[0].camera.focal).toBe(50);
  });
  it('writes CSV with quoting', () => {
    const csv = shotListCsv([shot('a', 'Say "hi", ok', 'line1\nline2')]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Shot,Name,Lens (mm),Sensor,Aspect,Camera height (ft),Note');
    expect(csv).toContain('"Say ""hi"", ok"');
    expect(csv).toContain('"line1\nline2"');
    expect(csv).toContain(',50,');
  });
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('builds a ZIP with the right signatures and entry count', () => {
    const z = zipStore([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'b.txt', data: new TextEncoder().encode('world!') }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(2);
  });
});
