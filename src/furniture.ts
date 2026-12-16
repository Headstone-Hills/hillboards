import type { Vec2 } from './snap.ts';

export type Size3 = [number, number, number];
interface WallSeg { a: Vec2; b: Vec2; thickness: number }

/**
 * A floor piece near a wall turns its back to it and pushes up flush.
 * `size` is (w, h, d) with the back at local -z; the result's `rot` is the y rotation (local +z points away from the wall).
 */
export function snapBackToWall(pos: Vec2, size: Size3, walls: WallSeg[], maxGap = 0.4): { pos: Vec2; rot: number } | null {
  let best: { pos: Vec2; rot: number; gap: number } | null = null;
  for (const w of walls) {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((pos[0] - w.a[0]) * dx + (pos[1] - w.a[1]) * dz) / len2));
    const cx = w.a[0] + dx * t, cz = w.a[1] + dz * t;
    const vx = pos[0] - cx, vz = pos[1] - cz;
    const dist = Math.hypot(vx, vz);
    if (dist < 1e-6) continue;
    const nx = vx / dist, nz = vz / dist;
    const gap = dist - w.thickness / 2 - size[2] / 2;
    if (Math.abs(gap) > maxGap || (best && Math.abs(gap) >= Math.abs(best.gap))) continue;
    const off = w.thickness / 2 + size[2] / 2;
    best = { pos: [cx + nx * off, cz + nz * off], rot: Math.atan2(nx, nz), gap };
  }
  return best ? { pos: best.pos, rot: best.rot } : null;
}

/** A wall piece on the face hit at `point` (x, y, z) with horizontal face normal `normal` (x, z). Its back lies on the surface. */
export function wallMountPlacement(point: [number, number, number], normal: Vec2, size: Size3, wallHeight: number) {
  const len = Math.hypot(normal[0], normal[1]) || 1;
  const nx = normal[0] / len, nz = normal[1] / len;
  const y = Math.max(0, Math.min(point[1] - size[1] / 2, Math.max(0, wallHeight - size[1])));
  return { pos: [point[0] + nx * size[2] / 2, point[2] + nz * size[2] / 2] as Vec2, y, rot: Math.atan2(nx, nz) };
}

/** Ceiling pieces hang with their top on the ceiling. */
export const ceilingY = (ceilingHeight: number, size: Size3) => Math.max(0, ceilingHeight - size[1]);
