import { describe, expect, it } from 'vitest';
import { DEFAULT_INFO, shotFacts, wallDistances } from './shotinfo.ts';
import { defaultLook } from './look.ts';
import { emptyProject } from './store.ts';

// a 4 m by 3 m room centred on the origin, walls 0.2 m thick
const c: [number, number][] = [[-2, -1.5], [2, -1.5], [2, 1.5], [-2, 1.5]];
const walls = c.map((a, i) => ({ a, b: c[(i + 1) % 4], thickness: 0.2 }));

describe('shot details', () => {
  it('measures to two walls at right angles, from their faces', () => {
    const got = wallDistances([1, 1], walls);
    expect(got.map((w) => w.side)).toEqual(['front', 'right']);
    expect(got[0].dist).toBeCloseTo(0.4); expect(got[1].dist).toBeCloseTo(0.9);
  });
  it('does not pick the two facing walls of a corridor', () => {
    expect(wallDistances([0, 0], walls.map((w) => ({ ...w }))).map((w) => w.side).sort()).toEqual(['back', 'right']);
  });
  it('lists only what was asked for, and skips an empty note', () => {
    const shot = { id: 's', name: 'Wide', note: '', camera: emptyProject().camera, figures: [], thumb: '' };
    const facts = shotFacts(shot, 0, walls, defaultLook(), new Set([...DEFAULT_INFO, 'note']));
    expect(facts.map((f) => f.key)).toEqual(DEFAULT_INFO);
    expect(facts[0].value).toBe('01 Wide');
    expect(shotFacts(shot, 0, [], defaultLook(), new Set(['iso']))).toEqual([{ key: 'iso', label: 'ISO', value: '800' }]);
  });
});
