/**
 * Split a scanned room mesh into its shell (floor, ceiling, walls) and everything else.
 *
 * A scan is one soup of triangles with walls and furniture fused together. We look for large, flat,
 * floor-to-ceiling surfaces: those are walls. Large flat surfaces at the bottom and top are the floor and
 * ceiling. All other triangles (tables, sofas, shelves, clutter) are "objects" and stay solid.
 *
 * Everything is measured in metres: pass the model-unit → metre `scale`.
 */
export const OBJECT = -1, FLOOR = 0, CEILING = 1, WALL0 = 2;

export interface WallPlane {
  /** Unit outward direction on the floor plane (x, z), in the mesh's own space. */
  outward: [number, number];
  /** Area-weighted centre of the wall's triangles, in metres. */
  center: [number, number, number];
  area: number;
  /** The wall's run along the floor, end to end (x, z), in metres: for snapping furniture against it. */
  a: [number, number];
  b: [number, number];
}

export interface Segmentation {
  /** Per triangle: OBJECT, FLOOR, CEILING, or WALL0 + index into `walls`. */
  labels: Int16Array;
  walls: WallPlane[];
  floorY: number | null;
  ceilingY: number | null;
}

const MIN_WALL_AREA = 3, MIN_WALL_WIDTH = 1.5, MIN_WALL_HEIGHT_FRAC = 0.85;
const PLANE_TOL = 0.12, ANGLE_TOL = (18 * Math.PI) / 180;

export function segmentRoom(pos: ArrayLike<number>, index: ArrayLike<number> | null, scale: number): Segmentation {
  const n = index ? Math.floor(index.length / 3) : Math.floor(pos.length / 9);
  const labels = new Int16Array(n).fill(OBJECT);
  const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n);
  const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n), ar = new Float32Array(n);
  const vtx = new Float32Array(n * 9); // the three corners of each triangle, in metres
  let yMin = Infinity, yMax = -Infinity;
  for (let t = 0; t < n; t++) {
    const i0 = index ? index[3 * t] : 3 * t, i1 = index ? index[3 * t + 1] : 3 * t + 1, i2 = index ? index[3 * t + 2] : 3 * t + 2;
    const ax = pos[3 * i0] * scale, ay = pos[3 * i0 + 1] * scale, az = pos[3 * i0 + 2] * scale;
    const bx = pos[3 * i1] * scale, by = pos[3 * i1 + 1] * scale, bz = pos[3 * i1 + 2] * scale;
    const qx = pos[3 * i2] * scale, qy = pos[3 * i2 + 1] * scale, qz = pos[3 * i2 + 2] * scale;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
    const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx;
    const len = Math.hypot(X, Y, Z);
    vtx.set([ax, ay, az, bx, by, bz, qx, qy, qz], 9 * t);
    cx[t] = (ax + bx + qx) / 3; cy[t] = (ay + by + qy) / 3; cz[t] = (az + bz + qz) / 3;
    if (len < 1e-12) continue; // degenerate
    ar[t] = len / 2; nx[t] = X / len; ny[t] = Y / len; nz[t] = Z / len;
    if (cy[t] < yMin) yMin = cy[t];
    if (cy[t] > yMax) yMax = cy[t];
  }
  const out: Segmentation = { labels, walls: [], floorY: null, ceilingY: null };
  if (!(yMax > yMin)) return out;
  const span = yMax - yMin;

  // ---- floor and ceiling: a big horizontal slab near the bottom / top ----
  const BIN = 0.04;
  const nb = Math.ceil(span / BIN) + 2;
  const hist = new Float64Array(nb);
  const binOf = (y: number) => Math.floor((y - yMin) / BIN) + 1; // bin 0 stays empty so a peak at the very bottom still has a neighbour
  for (let t = 0; t < n; t++) if (ar[t] > 0 && Math.abs(ny[t]) > 0.85) hist[binOf(cy[t])] += ar[t];
  const peak = (from: number, to: number) => {
    let best = -1, bv = 0;
    for (let b = Math.max(1, from); b < Math.min(nb - 1, to); b++) {
      const v = hist[b - 1] + hist[b] + hist[b + 1];
      if (v > bv) { bv = v; best = b; }
    }
    return { bin: best, area: bv };
  };
  const lo = peak(0, binOf(yMin + 0.4 * span) + 1), hi = peak(binOf(yMin + 0.6 * span), nb);
  /** Area-weighted mean height of the horizontal triangles around a histogram peak. */
  const levelAt = (bin: number) => {
    const c = yMin + (bin - 0.5) * BIN;
    let s = 0, a = 0;
    for (let t = 0; t < n; t++) if (ar[t] > 0 && Math.abs(ny[t]) > 0.85 && Math.abs(cy[t] - c) <= 1.5 * BIN) { s += cy[t] * ar[t]; a += ar[t]; }
    return a > 0 ? s / a : c;
  };
  if (lo.bin >= 0 && lo.area >= 2) out.floorY = levelAt(lo.bin);
  if (hi.bin >= 0 && hi.area >= 2) out.ceilingY = levelAt(hi.bin);
  if (out.floorY !== null && out.ceilingY !== null && out.ceilingY - out.floorY < 1.8) out.ceilingY = null;
  for (let t = 0; t < n; t++) {
    if (ar[t] === 0 || Math.abs(ny[t]) < 0.85) continue;
    if (out.floorY !== null && Math.abs(cy[t] - out.floorY) <= 0.08) labels[t] = FLOOR;
    else if (out.ceilingY !== null && Math.abs(cy[t] - out.ceilingY) <= 0.08) labels[t] = CEILING;
  }
  const roomH = out.floorY !== null && out.ceilingY !== null ? out.ceilingY - out.floorY : Math.min(2.5, span);

  // ---- walls: tall flat vertical surfaces, found one direction at a time ----
  const ang = new Float32Array(n);
  const pool: number[] = [];
  for (let t = 0; t < n; t++) {
    if (ar[t] === 0 || labels[t] !== OBJECT || Math.abs(ny[t]) > 0.35) continue;
    let a = Math.atan2(nz[t], nx[t]); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI; // normal direction, sign-free
    ang[t] = a; pool.push(t);
  }
  const ABINS = 180;
  const ah = new Float64Array(ABINS);
  for (const t of pool) ah[Math.min(ABINS - 1, Math.floor((ang[t] / Math.PI) * ABINS))] += ar[t];
  const sm = (a: Float64Array, i: number, r: number, m: number, wrap: boolean) => {
    let s = 0;
    for (let k = -r; k <= r; k++) { let j = i + k; if (wrap) j = (j + m) % m; else if (j < 0 || j >= m) continue; s += a[j]; }
    return s;
  };
  const assigned = new Uint8Array(n);
  const wallDirs: number[] = [];
  const dirSm = new Float64Array(ABINS);
  for (let i = 0; i < ABINS; i++) dirSm[i] = sm(ah, i, 3, ABINS, true);
  for (let iter = 0; iter < 8; iter++) {
    let bi = 0; for (let i = 1; i < ABINS; i++) if (dirSm[i] > dirSm[bi]) bi = i;
    if (dirSm[bi] < MIN_WALL_AREA) break;
    // refine with a circular mean of doubled angles (sign-free direction)
    let sx = 0, sy = 0;
    const c0 = ((bi + 0.5) / ABINS) * Math.PI;
    for (const t of pool) { let d = Math.abs(ang[t] - c0); d = Math.min(d, Math.PI - d); if (d < (6 * Math.PI) / 180) { sx += ar[t] * Math.cos(2 * ang[t]); sy += ar[t] * Math.sin(2 * ang[t]); } }
    let th = Math.atan2(sy, sx) / 2; if (th < 0) th += Math.PI;
    wallDirs.push(th);
    for (let k = -12; k <= 12; k++) dirSm[(bi + k + ABINS) % ABINS] = 0;
  }

  // floor centre, used to decide which way is outward
  let fx = 0, fz = 0, fa = 0;
  for (let t = 0; t < n; t++) if (labels[t] === FLOOR) { fx += cx[t] * ar[t]; fz += cz[t] * ar[t]; fa += ar[t]; }
  if (fa === 0) for (let t = 0; t < n; t++) { fx += cx[t] * ar[t]; fz += cz[t] * ar[t]; fa += ar[t]; }
  fx /= Math.max(fa, 1e-9); fz /= Math.max(fa, 1e-9);

  /** Each accepted wall's frame, kept for the clean-up pass below. */
  const frames: { ux: number; uz: number; th: number; d0: number; vLo: number; vHi: number; yLo: number; yHi: number }[] = [];
  for (const th of wallDirs) {
    const ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
    const group: number[] = [];
    for (const t of pool) {
      if (assigned[t]) continue;
      let d = Math.abs(ang[t] - th); d = Math.min(d, Math.PI - d);
      if (d <= ANGLE_TOL) group.push(t);
    }
    if (!group.length) continue;
    // offsets along the wall normal
    let dMin = Infinity, dMax = -Infinity;
    for (const t of group) { const d = ux * cx[t] + uz * cz[t]; if (d < dMin) dMin = d; if (d > dMax) dMax = d; }
    const DB = 0.05, dn = Math.ceil((dMax - dMin) / DB) + 3;
    const dh = new Float64Array(dn);
    for (const t of group) dh[Math.floor((ux * cx[t] + uz * cz[t] - dMin) / DB) + 1] += ar[t];
    const dSm = new Float64Array(dn);
    for (let i = 0; i < dn; i++) dSm[i] = sm(dh, i, 2, dn, false);
    for (let plane = 0; plane < 6; plane++) {
      let bi = 0; for (let i = 1; i < dn; i++) if (dSm[i] > dSm[bi]) bi = i;
      if (dSm[bi] < MIN_WALL_AREA) break;
      const dc = dMin + (bi - 0.5) * DB; // bin centre; the smoothed peak is flat-topped, so refine it below
      let rs = 0, ra = 0;
      for (const t of group) { if (assigned[t]) continue; const d = ux * cx[t] + uz * cz[t]; if (Math.abs(d - dc) <= 0.2) { rs += d * ar[t]; ra += ar[t]; } }
      const d0 = ra > 0 ? rs / ra : dc;
      for (let k = -4; k <= 4; k++) if (bi + k >= 0 && bi + k < dn) dSm[bi + k] = 0; // never look here again
      const members: number[] = [];
      let area = 0, mx = 0, my = 0, mz = 0, vLo = Infinity, vHi = -Infinity, yLo = Infinity, yHi = -Infinity;
      for (const t of group) {
        if (assigned[t]) continue;
        if (Math.abs(ux * cx[t] + uz * cz[t] - d0) > PLANE_TOL) continue;
        members.push(t); area += ar[t]; mx += cx[t] * ar[t]; my += cy[t] * ar[t]; mz += cz[t] * ar[t];
        for (let k = 0; k < 3; k++) { // extents from the real corners, not the centroids
          const v = vx * vtx[9 * t + 3 * k] + vz * vtx[9 * t + 3 * k + 2], y = vtx[9 * t + 3 * k + 1];
          if (v < vLo) vLo = v; if (v > vHi) vHi = v;
          if (y < yLo) yLo = y; if (y > yHi) yHi = y;
        }
      }
      // A wall is wide, floor-to-ceiling and big. A wardrobe or shelf is not.
      if (area < MIN_WALL_AREA || vHi - vLo < MIN_WALL_WIDTH || yHi - yLo < MIN_WALL_HEIGHT_FRAC * roomH) continue;
      const wx = mx / area, wy = my / area, wz = mz / area;
      let ox = ux, oz = uz;
      if (ox * (wx - fx) + oz * (wz - fz) < 0) { ox = -ox; oz = -oz; }
      const label = WALL0 + out.walls.length;
      for (const t of members) { labels[t] = label; assigned[t] = 1; }
      out.walls.push({ outward: [ox, oz], center: [wx, wy, wz], area, a: [d0 * ux + vLo * vx, d0 * uz + vLo * vz], b: [d0 * ux + vHi * vx, d0 * uz + vHi * vz] });
      frames.push({ ux, uz, th, d0, vLo, vHi, yLo, yHi });
    }
  }

  // ---- clean-up: wall surfaces in a scan are bumpy (posters, cables, noise), so adopt nearby fragments ----
  const ADOPT_DIST = 0.2, ADOPT_ANGLE = (35 * Math.PI) / 180, MARGIN = 0.1;
  for (let t = 0; t < n; t++) {
    if (labels[t] !== OBJECT || ar[t] === 0 || Math.abs(ny[t]) > 0.6) continue;
    let a = Math.atan2(nz[t], nx[t]); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI;
    let best = -1, bd = ADOPT_DIST;
    for (let w = 0; w < frames.length; w++) {
      const f = frames[w];
      let da = Math.abs(a - f.th); da = Math.min(da, Math.PI - da);
      if (da > ADOPT_ANGLE) continue;
      const d = Math.abs(f.ux * cx[t] + f.uz * cz[t] - f.d0);
      if (d > bd) continue;
      const v = -f.uz * cx[t] + f.ux * cz[t];
      if (v < f.vLo - MARGIN || v > f.vHi + MARGIN || cy[t] < f.yLo - MARGIN || cy[t] > f.yHi + MARGIN) continue;
      bd = d; best = w;
    }
    if (best >= 0) { labels[t] = WALL0 + best; out.walls[best].area += ar[t]; }
  }
  return out;
}
