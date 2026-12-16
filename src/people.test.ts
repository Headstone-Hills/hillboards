import { describe, expect, it } from 'vitest';
import { PEOPLE, labelOf, partOf, typeOf } from './people.ts';

describe('extra people', () => {
  it('names and types the characters', () => {
    expect(labelOf('Adults', 'Female_Adult_03')).toBe('Woman 3');
    expect(labelOf('Professions', 'Business_Male_02')).toBe('Business man 2');
    expect(labelOf('Children', 'Female_Child_01')).toBe('Girl 1');
    expect(typeOf('Professions', 'Medical_Female_01')).toBe('female');
    expect(typeOf('Adults', 'Male_Adult_01')).toBe('male');
  });
  it('matches textures to parts of the model', () => {
    expect(partOf('m003_body_color.tga')).toBe('body');
    expect(partOf('f015_glasses_opacity_color.tga')).toBe('glasses_opacity');
    expect(partOf('f204_color.tga')).toBe('');
  });
  it('lists the whole library once each', () => {
    expect(PEOPLE.length).toBeGreaterThan(100);
    expect(new Set(PEOPLE.map((p) => p.id)).size).toBe(PEOPLE.length);
  });
});
