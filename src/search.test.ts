import { describe, expect, it } from 'vitest';
import { matches } from './search.ts';

describe('catalog search', () => {
  it('needs every word, in any order and case', () => {
    expect(matches('low bench', 'Bench cushion low Living floor')).toBe(true);
    expect(matches('BENCH bed', 'Bench cushion low Living floor')).toBe(false);
    expect(matches('  ', 'anything')).toBe(true);
  });
  it('knows a couch is a sofa', () => { expect(matches('couch', 'Lounge sofa Living floor')).toBe(true); });
});
