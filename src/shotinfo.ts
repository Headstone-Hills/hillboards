/** The camera setup written beside, or onto, an exported shot. */
import { aspectRatio, fieldOfView, sensorById } from './lens.ts';
import { fmtFt } from './units.ts';
import type { Look } from './look.ts';
import type { Shot } from './store.ts';
import type { Vec2 } from './snap.ts';

export const SHOT_INFO = [
  ['shot', 'Shot'], ['focal', 'Lens'], ['sensor', 'Sensor'], ['aspect', 'Aspect'], ['height', 'Camera height'], ['walls', 'Distance to walls'],
  ['tilt', 'Tilt'], ['pan', 'Pan'], ['roll', 'Roll'], ['fov', 'Field of view'], ['aperture', 'Aperture'], ['shutter', 'Shutter'], ['iso', 'ISO'], ['focus', 'Focus distance'], ['note', 'Note'],
] as const;
export type InfoKey = (typeof SHOT_INFO)[number][0];
export const DEFAULT_INFO: InfoKey[] = ['shot', 'focal', 'sensor', 'aspect', 'height', 'walls', 'tilt', 'pan'];

export interface WallRun { a: Vec2; b: Vec2; thickness: number }

/**
 * The nearest wall, and the nearest one that is not parallel to it: two distances that fix a spot on the floor.
 * Walls are named by where they are on the top-down plan: back (top), front, left, right.
 */
export function wallDistances(pos: Vec2, walls: WallRun[]): { dist: number; side: string }[] {
  const found = walls.flatMap((w) => {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
    if (len < 0.05) return [];
    const t = Math.max(0, Math.min(1, ((pos[0] - w.a[0]) * dx + (pos[1] - w.a[1]) * dz) / (len * len)));
    const x = w.a[0] + dx * t - pos[0], z = w.a[1] + dz * t - pos[1];
    const side = Math.abs(x) > Math.abs(z) ? (x < 0 ? 'left' : 'right') : z < 0 ? 'back' : 'front';
    return [{ dist: Math.max(0, Math.hypot(x, z) - w.thickness / 2), side, dir: [dx / len, dz / len] as Vec2 }];
  }).sort((a, b) => a.dist - b.dist);
  const first = found[0];
  if (!first) return [];
  const second = found.find((w) => Math.abs(w.dir[0] * first.dir[0] + w.dir[1] * first.dir[1]) < 0.7) ?? found[1];
  return (second ? [first, second] : [first]).map(({ dist, side }) => ({ dist, side }));
}

const signed = (v: number) => `${Math.round(v * 10) / 10}°`;

/** The chosen facts about a shot, in the order listed above. Lengths are stored in metres and shown in feet. */
export function shotFacts(shot: Shot, index: number, walls: WallRun[], look: Look, on: ReadonlySet<InfoKey>): { key: InfoKey; label: string; value: string }[] {
  const c = shot.camera, sensor = sensorById(c.sensor);
  const value: Record<InfoKey, () => string> = {
    shot: () => `${String(index + 1).padStart(2, '0')} ${shot.name}`.trim(),
    focal: () => `${c.focal} mm`,
    sensor: () => sensor.label,
    aspect: () => c.aspect,
    height: () => fmtFt(c.height),
    walls: () => wallDistances(c.pos, walls).map((w) => `${fmtFt(w.dist)} from ${w.side} wall`).join(', ') || 'no walls',
    tilt: () => signed(c.tilt),
    pan: () => signed(c.pan),
    roll: () => signed(c.roll),
    fov: () => { const f = fieldOfView(c.focal, sensor.width, aspectRatio(c.aspect)); return `${f.h.toFixed(1)}° × ${f.v.toFixed(1)}°`; },
    aperture: () => `f/${look.aperture}`,
    shutter: () => `1/${look.shutter} s`,
    iso: () => String(look.iso),
    focus: () => fmtFt(look.focus),
    note: () => shot.note.trim(),
  };
  return SHOT_INFO.filter(([k]) => on.has(k)).map(([key, label]) => ({ key, label, value: value[key]() })).filter((f) => f.value);
}
