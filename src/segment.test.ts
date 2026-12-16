import { describe, expect, it } from 'vitest';
import { CEILING, FLOOR, OBJECT, WALL0, segmentRoom } from './segment.ts';

/** Triangle soup builder: quads as two triangles. */
class Soup {
  p: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]) { this.p.push(...a, ...b, ...c, ...a, ...c, ...d); }
  /** Axis-aligned box from min to max, all six faces. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
  }
  rotated(deg: number): number[] {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), out: number[] = [];
    for (let i = 0; i < this.p.length; i += 3) out.push(this.p[i] * c + this.p[i + 2] * s, this.p[i + 1], -this.p[i] * s + this.p[i + 2] * c);
    return out;
  }
}

/** A 5 x 4 m room, 2.5 m high, with an open top view of a table and a wardrobe inside. */
function room(rot: number) {
  const s = new Soup();
  s.quad([0, 0, 0], [5, 0, 0], [5, 0, 4], [0, 0, 4]); // floor
  s.quad([0, 2.5, 0], [5, 2.5, 0], [5, 2.5, 4], [0, 2.5, 4]); // ceiling
  s.quad([0, 0, 0], [5, 0, 0], [5, 2.5, 0], [0, 2.5, 0]);
  s.quad([0, 0, 4], [5, 0, 4], [5, 2.5, 4], [0, 2.5, 4]);
  s.quad([0, 0, 0], [0, 0, 4], [0, 2.5, 4], [0, 2.5, 0]);
  s.quad([5, 0, 0], [5, 0, 4], [5, 2.5, 4], [5, 2.5, 0]);
  const wallTris = s.p.length / 9;
  s.box(1.5, 0, 1.5, 2.7, 0.75, 2.3); // table: 1.2 x 0.8 top at 0.75 m
  s.box(3.2, 0, 1.0, 4.2, 1.9, 1.6); // wardrobe standing in the room
  return { pos: s.rotated(rot), wallTris };
}

describe('segmentRoom', () => {
  for (const rot of [0, 30, 62]) {
    it(`finds floor, ceiling and four walls and leaves furniture as objects (room turned ${rot}°)`, () => {
      const { pos, wallTris } = room(rot);
      const seg = segmentRoom(pos, null, 1);
      expect(seg.floorY).toBeCloseTo(0, 1);
      expect(seg.ceilingY).toBeCloseTo(2.5, 1);
      expect(seg.walls.length).toBe(4);
      const kinds = (from: number, to: number) => Array.from(seg.labels.slice(from, to));
      expect(kinds(0, 2).every((l) => l === FLOOR)).toBe(true);
      expect(kinds(2, 4).every((l) => l === CEILING)).toBe(true);
      expect(kinds(4, wallTris).every((l) => l >= WALL0)).toBe(true);
      // Furniture: every face is an object except the bottoms, which lie flat on the floor and count as floor.
      const furniture = kinds(wallTris, seg.labels.length);
      const bottoms = new Set([8, 9, 20, 21]); // 5th quad of each box (2 triangles); the wardrobe box starts at triangle 12
      furniture.forEach((l, i) => expect(l).toBe(bottoms.has(i) ? FLOOR : OBJECT));
    });
  }

  it('points each wall outward, away from the room centre', () => {
    const { pos } = room(0);
    const seg = segmentRoom(pos, null, 1);
    for (const w of seg.walls) {
      const toWall = [w.center[0] - 2.5, w.center[2] - 2];
      expect(w.outward[0] * toWall[0] + w.outward[1] * toWall[1]).toBeGreaterThan(1.5);
    }
  });

  it('reports each wall as a run along the floor that lies on the wall and is as long as the wall', () => {
    const { pos } = room(0);
    const seg = segmentRoom(pos, null, 1);
    const lens = seg.walls.map((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])).sort((a, b) => a - b);
    expect(lens[0]).toBeGreaterThan(3.7); expect(lens[1]).toBeGreaterThan(3.7);
    expect(lens[2]).toBeGreaterThan(4.7); expect(lens[3]).toBeGreaterThan(4.7);
    for (const w of seg.walls) { // the run sits on the wall: its midpoint is on the room's edge
      const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
      expect(Math.min(Math.abs(mx), Math.abs(mx - 5), Math.abs(mz), Math.abs(mz - 4))).toBeLessThan(0.1);
    }
  });

  it('respects the unit scale (a room modelled in millimetres)', () => {
    const { pos } = room(0);
    const seg = segmentRoom(pos.map((v) => v * 1000), null, 0.001);
    expect(seg.walls.length).toBe(4);
    expect(seg.ceilingY).toBeCloseTo(2.5, 1);
  });

  it('treats a lone object as all objects', () => {
    const s = new Soup(); s.box(0, 0, 0, 1, 0.8, 0.6);
    const seg = segmentRoom(s.p, null, 1);
    expect(seg.walls.length).toBe(0);
    expect(Array.from(seg.labels).every((l) => l === OBJECT)).toBe(true);
  });
});
