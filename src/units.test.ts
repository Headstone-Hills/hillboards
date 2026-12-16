import { describe, expect, it } from 'vitest';
import { fmtFt, fromFt, ftValue } from './units.ts';

describe('feet', () => {
  it('formats feet and inches, carrying 12 inches into a foot', () => {
    expect(fmtFt(1.753)).toBe('5′ 9″');
    expect(fmtFt(fromFt(5.999))).toBe('6′ 0″');
    expect(fmtFt(-fromFt(1.5))).toBe('-1′ 6″');
    expect(fmtFt(0)).toBe('0′ 0″');
  });
  it('round-trips input values', () => {
    expect(ftValue(fromFt(9))).toBe(9);
  });
});
