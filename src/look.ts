/**
 * Virtual exposure, colour temperature and depth-of-field maths.
 *
 * three.js has no physical camera exposure, so everything here drives a visual
 * approximation for judging light balance and focus. It is not a light meter.
 */

export interface Look {
  /** f-number. */
  aperture: number;
  /** Shutter speed as the denominator: 50 means 1/50 s. */
  shutter: number;
  iso: number;
  /** Neutral density in stops. */
  nd: number;
  filter: 'none' | 'warm' | 'cool';
  /** 0..1 */
  filterStrength: number;
  bw: boolean;
  dof: boolean;
  /** Focus distance from the camera, metres. */
  focus: number;
  shadows: boolean;
  /** Turns shadows and blur off at once without losing their settings. */
  fast: boolean;
}

export const defaultLook = (): Look => ({ aperture: 4, shutter: 50, iso: 800, nd: 0, filter: 'none', filterStrength: 0.5, bw: false, dof: false, focus: 3, shadows: false, fast: false });

export const APERTURES = [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
export const SHUTTERS = [24, 30, 48, 50, 60, 100, 120, 250, 500, 1000];
export const ISOS = [100, 200, 400, 800, 1600, 3200, 6400];

/** Exposure value at ISO 100: lower is brighter. */
export const exposureValue = (aperture: number, shutter: number, iso: number) =>
  Math.log2(aperture * aperture * shutter) - Math.log2(iso / 100);

/** Reference setting that renders the scene at its natural brightness: f/4, 1/50 s, ISO 800. */
export const REFERENCE_EV = exposureValue(4, 50, 800);

/** Linear brightness multiplier relative to the reference (1 = unchanged). ND filters subtract stops. */
export const exposureGain = (l: Pick<Look, 'aperture' | 'shutter' | 'iso' | 'nd'>) =>
  Math.pow(2, REFERENCE_EV - exposureValue(l.aperture, l.shutter, l.iso) - l.nd);

/** Brightness change in stops relative to the reference. */
export const stopsFromReference = (l: Pick<Look, 'aperture' | 'shutter' | 'iso' | 'nd'>) => Math.log2(exposureGain(l));

/** sRGB colour (0..1 per channel) of a black-body-like light at `kelvin`, brightest channel normalised to 1. */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = Math.max(1000, Math.min(15000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}

/** RGB multiplier for the warming / cooling filters (linear light), blended by strength. */
export function filterTint(filter: Look['filter'], strength: number): [number, number, number] {
  const target: [number, number, number] = filter === 'warm' ? [1.15, 1.0, 0.8] : filter === 'cool' ? [0.82, 1.0, 1.18] : [1, 1, 1];
  const k = Math.max(0, Math.min(1, strength));
  return target.map((v) => 1 + (v - 1) * k) as [number, number, number];
}

/**
 * Diameter of the blur circle on the sensor, in mm, for a point at `distance` metres when
 * focused at `focus` metres (thin-lens formula). Zero in focus, growing with defocus.
 */
export function circleOfConfusionMm(focalMm: number, aperture: number, focus: number, distance: number): number {
  const s1 = focus * 1000, d = Math.max(distance, 0.05) * 1000;
  if (s1 <= focalMm * 1.01) return 0;
  return ((focalMm * focalMm) / (aperture * (s1 - focalMm))) * (Math.abs(d - s1) / d);
}
