/** Turn and shift a scanned room so its walls run along the grid and its floor is at level 0. */
type Vec2 = [number, number];

export interface Alignment { rotY: number; offset: [number, number, number] }

/**
 * `runs` are the detected walls and `floor` the floor's height, all in the scan's own units; `scale` is metres per unit.
 * Of the four ways to square a room up, the one nearest the current turn `rotY` (degrees) is taken.
 */
export function alignScan(runs: { a: Vec2; b: Vec2 }[], floor: number, scale: number, current: Alignment, grid: number): Alignment {
  const y = -floor * scale || 0;
  if (!runs.length) return { rotY: current.rotY, offset: [current.offset[0], y, current.offset[2]] };
  let sx = 0, sy = 0; // mean wall direction, four-fold so that walls at right angles agree; long walls count for more
  for (const { a, b } of runs) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    sx += len * Math.cos(4 * angle); sy += len * Math.sin(4 * angle);
  }
  const quarter = Math.PI / 2, mean = Math.atan2(sy, sx) / 4;
  const turn = mean + quarter * Math.round(((current.rotY * Math.PI) / 180 - mean) / quarter);
  // where the wall ends land after turning, the way three.js turns about the vertical
  const ends = runs.flatMap((r) => [r.a, r.b]).map(([x, z]): Vec2 => [(x * Math.cos(turn) + z * Math.sin(turn)) * scale, (-x * Math.sin(turn) + z * Math.cos(turn)) * scale]);
  const onGrid = (v: number) => (grid > 0 ? Math.round(v / grid) * grid - v : 0);
  return { rotY: Math.round((turn * 18000) / Math.PI) / 100 || 0, offset: [onGrid(Math.min(...ends.map((p) => p[0]))), y, onGrid(Math.min(...ends.map((p) => p[1])))] };
}
