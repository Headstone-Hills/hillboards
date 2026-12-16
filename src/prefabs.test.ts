import { describe, expect, it } from 'vitest';
import { PREFABS, PREFAB_TYPES, buildPrefab, pieceOf, placePieces, type Placed, type Prefab, type Side } from './prefabs.ts';

type Box = { x0: number; x1: number; z0: number; z1: number };
const boxOf = (q: Placed): Box => {
  const turned = Math.abs(Math.sin(q.rot)) > 0.5, w = turned ? q.d : q.w, d = turned ? q.w : q.d;
  return { x0: q.x - w / 2, x1: q.x + w / 2, z0: q.z - d / 2, z1: q.z + d / 2 };
};
const hit = (a: Box, b: Box, slack = 0.12) => a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;
/** The floor in front of an opening, `deep` feet into the room. */
const before = (p: Prefab, side: Side, at: number, width: number, deep: number): Box =>
  side === 'N' ? { x0: at - width / 2, x1: at + width / 2, z0: 0, z1: deep } : side === 'S' ? { x0: at - width / 2, x1: at + width / 2, z0: p.d - deep, z1: p.d }
    : side === 'W' ? { x0: 0, x1: deep, z0: at - width / 2, z1: at + width / 2 } : { x0: p.w - deep, x1: p.w, z0: at - width / 2, z1: at + width / 2 };
const standing = (q: Placed) => q.y === 0 && pieceOf(q.k)!.mount === 'floor' && !q.k.startsWith('rug');
const tucks = (a: Placed, b: Placed) => /^(chair|stool|bench)/.test(a.k) && /^(table|desk|kitchenBar)/.test(b.k);
/** Pieces that are made to meet: the two arms of a kitchen. */
const joins = (a: Placed, b: Placed) => a.k.startsWith('kitchenCabinetCorner') && b.k.startsWith('kitchen');

describe('ready-made rooms', () => {
  it('has at least four of every kind of room, with unique ids', () => {
    for (const t of PREFAB_TYPES) expect(PREFABS.filter((p) => p.type === t).length, t).toBeGreaterThanOrEqual(4);
    expect(new Set(PREFABS.map((p) => p.id)).size).toBe(PREFABS.length);
  });

  it.each(PREFABS)('$name is sensibly laid out', (p) => {
    const all = placePieces(p), floor = all.filter(standing), problems: string[] = [];
    const say = (q: Placed) => `${q.k}@${q.x.toFixed(1)},${q.z.toFixed(1)}`;
    for (const q of all) {
      const b = boxOf(q);
      if (!q.k.startsWith('rug') && (b.x0 < -0.1 || b.z0 < -0.1 || b.x1 > p.w + 0.1 || b.z1 > p.d + 0.1)) problems.push(`${say(q)} is through a wall`);
    }
    floor.forEach((a, i) => floor.slice(i + 1).forEach((b) => {
      if (hit(boxOf(a), boxOf(b)) && !tucks(a, b) && !tucks(b, a) && !joins(a, b) && !joins(b, a)) problems.push(`${say(a)} overlaps ${say(b)}`);
    }));
    expect(p.gaps.some((g) => g.kind === 'door')).toBe(true);
    for (const g of p.gaps) {
      const width = g.width ?? (g.kind === 'door' ? 3 : 4), len = g.on === 'N' || g.on === 'S' ? p.w : p.d;
      if (g.at - width / 2 < 0 || g.at + width / 2 > len) problems.push(`${g.kind} on ${g.on} is wider than its wall`);
      const zone = before(p, g.on, g.at, width, g.kind === 'door' ? 2.6 : 0.6);
      const sill = g.sill ?? (g.kind === 'door' ? 0 : 3);
      for (const q of all.filter((x) => pieceOf(x.k)!.mount !== 'ceiling' && !x.k.startsWith('rug'))) {
        if (hit(boxOf(q), zone) && q.y + q.h > sill + 0.2) problems.push(`${say(q)} blocks the ${g.kind} on ${g.on}`);
      }
    }
    expect(problems).toEqual([]);
    const built = buildPrefab(p, () => 'x');
    expect(built.props.length).toBe(p.items.length);
  });
});
