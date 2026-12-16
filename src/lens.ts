/**
 * Real lens maths. All sensor sizes are millimetres of the recorded area's
 * long (horizontal) side, taken from manufacturer specifications:
 *
 * - Full frame 35.6 mm: Sony FX3 (35.6 x 23.8 mm), sony.com FX3 specifications.
 * - ARRI Alexa Mini LF, LF Open Gate 36.70 x 25.54 mm: ARRI recording formats poster.
 * - ARRI Alexa 35, 4.6K Open Gate 27.99 x 19.22 mm: ARRI recording formats poster.
 * - Super 35: ARRI Alexa 35 4K 16:9 mode, 24.88 x 14.00 mm: ARRI Alexa 35 page.
 * - Blackmagic Pocket Cinema Camera 6K, Super 35 23.10 x 12.99 mm: Blackmagic spec / Wikipedia table.
 * - Micro Four Thirds 17.3 x 13.0 mm: Panasonic Lumix G-series specifications.
 * - iPhone 16 Pro Max: Apple publishes lenses only as 35 mm equivalents (ultra wide 13 mm,
 *   main 24 mm, telephoto 5x = 120 mm; support.apple.com/121032) and the main sensor as 1/1.28".
 *   Apple does not publish true focal lengths or sensor dimensions, so this preset works in
 *   35 mm-equivalent focal lengths on a 4:3 frame whose diagonal matches a 36 x 24 mm frame
 *   (34.6 x 26.0 mm). The 2x / 48 mm lens is a crop of the main sensor; its value comes from
 *   Apple's camera app labels and was not confirmed in the sources checked.
 */
export interface Sensor {
  id: string;
  label: string;
  /** Width (long side) of the recorded area, mm. */
  width: number;
  /** Height at the sensor's native aspect, mm (for display). */
  height: number;
  /** Short name for captions. */
  short: string;
  /** Focal lengths are entered as 35 mm equivalents (phones). */
  equivalent?: boolean;
  /** Lens buttons shown instead of the cine primes. */
  lenses?: { mm: number; label: string }[];
}

export const SENSORS: Sensor[] = [
  { id: 'ff', short: 'FF', label: 'Full frame (Sony FX3) 35.6 × 23.8', width: 35.6, height: 23.8 },
  { id: 'lf', short: 'LF', label: 'ARRI Mini LF Open Gate 36.7 × 25.5', width: 36.7, height: 25.54 },
  { id: 'a35og', short: 'A35 OG', label: 'ARRI Alexa 35 Open Gate 28.0 × 19.2', width: 27.99, height: 19.22 },
  { id: 's35', short: 'S35', label: 'Super 35 (Alexa 35 4K) 24.9 × 14.0', width: 24.88, height: 14.0 },
  { id: 'bmpcc', short: 'BMPCC S35', label: 'Blackmagic Pocket 6K S35 23.1 × 13.0', width: 23.1, height: 12.99 },
  { id: 'iphone', short: 'iPhone 16 Pro Max', label: 'iPhone 16 Pro Max (35 mm-equiv. lenses, 4:3)', width: 34.6, height: 26.0, equivalent: true, lenses: [{ mm: 13, label: '0.5× 13' }, { mm: 24, label: '1× 24' }, { mm: 48, label: '2× 48' }, { mm: 120, label: '5× 120' }] },
  { id: 'mft', short: 'MFT', label: 'Micro Four Thirds 17.3 × 13.0', width: 17.3, height: 13.0 },
];

export interface AspectDef { id: string; label: string; ratio: number }
export const ASPECTS: AspectDef[] = [
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '2.39:1', label: '2.39:1', ratio: 2.39 },
  { id: '1.85:1', label: '1.85:1', ratio: 1.85 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export const PRIMES = [14, 18, 24, 35, 50, 85, 135, 200];

export const aspectRatio = (id: string) => (ASPECTS.find((a) => a.id === id) ?? ASPECTS[0]).ratio;
export const sensorById = (id: string) => SENSORS.find((s) => s.id === id) ?? SENSORS[0];

/**
 * Frame size in mm: the sensor's long side spans the longer frame edge,
 * and the other edge follows the aspect ratio (a crop, as in real cameras).
 */
export function frameSize(sensorWidth: number, ratio: number): { w: number; h: number } {
  return ratio >= 1 ? { w: sensorWidth, h: sensorWidth / ratio } : { w: sensorWidth * ratio, h: sensorWidth };
}

const deg = (r: number) => (r * 180) / Math.PI;

/** Horizontal and vertical field of view in degrees. */
export function fieldOfView(focalMm: number, sensorWidth: number, ratio: number): { h: number; v: number } {
  const f = frameSize(sensorWidth, ratio);
  return { h: deg(2 * Math.atan(f.w / (2 * focalMm))), v: deg(2 * Math.atan(f.h / (2 * focalMm))) };
}
