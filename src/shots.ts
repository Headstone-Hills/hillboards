import { fmtFt, toFt } from './units.ts';
import type { Shot } from './store.ts';
import { sensorById } from './lens.ts';

export const shotNumber = (i: number) => String(i + 1).padStart(2, '0');

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Numbered file name for exported shot `index` (0-based), e.g. `shot-02-kitchen-wide.png`. */
export const shotFileName = (shot: Shot, index: number) => {
  const name = slug(shot.name);
  return `shot-${shotNumber(index)}${name ? '-' + name : ''}.png`;
};

/** Move item `from` to `to`, returning a new array. */
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const out = arr.slice();
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

/** Copy of the shot placed right after the original. */
export function duplicateShot(shots: Shot[], id: string, newId: string): Shot[] {
  const i = shots.findIndex((s) => s.id === id);
  if (i < 0) return shots;
  const src = shots[i];
  const copy: Shot = { ...src, id: newId, name: `${src.name} copy`, camera: { ...src.camera }, figures: src.figures.map((f) => ({ ...f })) };
  const out = shots.slice();
  out.splice(i + 1, 0, copy);
  return out;
}

const csvCell = (v: string | number) => {
  const t = String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** The shot list as CSV: number, name, lens, sensor, aspect, camera height, note. */
export function shotListCsv(shots: Shot[]): string {
  const rows = [['Shot', 'Name', 'Lens (mm)', 'Sensor', 'Aspect', 'Camera height (ft)', 'Note']];
  shots.forEach((s, i) => {
    rows.push([shotNumber(i), s.name, String(s.camera.focal), sensorById(s.camera.sensor).label, s.camera.aspect, toFt(s.camera.height).toFixed(2), s.note]);
  });
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** One-line description printed onto exported images. */
export function burnInText(shot: Shot, index: number): string {
  const c = shot.camera;
  const sensor = sensorById(c.sensor);
  return `Shot ${shotNumber(index)}  ${c.focal} mm  ${sensor.label.split(' ')[0] === 'Super' ? 'Super 35' : sensor.label.replace(/\s\d.*$/, '')}  ${c.aspect}  camera ${fmtFt(c.height)}`;
}

// ---- Minimal ZIP writer (stored, no compression: PNGs are already compressed) ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: DataView, o: number, n: number) => v.setUint16(o, n, true);
  const u32 = (v: DataView, o: number, n: number) => v.setUint32(o, n, true);
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    u32(lv, 0, 0x04034b50); u16(lv, 4, 20); u16(lv, 6, 0x0800); u16(lv, 8, 0); u16(lv, 10, 0); u16(lv, 12, 0x21);
    u32(lv, 14, crc); u32(lv, 18, f.data.length); u32(lv, 22, f.data.length); u16(lv, 26, name.length); u16(lv, 28, 0);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    u32(cv, 0, 0x02014b50); u16(cv, 4, 20); u16(cv, 6, 20); u16(cv, 8, 0x0800); u16(cv, 10, 0); u16(cv, 12, 0); u16(cv, 14, 0x21);
    u32(cv, 16, crc); u32(cv, 20, f.data.length); u32(cv, 24, f.data.length); u16(cv, 28, name.length);
    u32(cv, 42, offset);
    cen.set(name, 46);
    chunks.push(local, f.data);
    central.push(cen);
    offset += local.length + f.data.length;
  }
  const cenSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  u32(ev, 0, 0x06054b50); u16(ev, 8, files.length); u16(ev, 10, files.length); u32(ev, 12, cenSize); u32(ev, 16, offset);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
