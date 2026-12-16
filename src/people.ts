/** Downloading extra Rocketbox people on request and keeping them in this browser. */
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { ROCKETBOX } from './rocketbox.ts';
import type { FigureType } from './store.ts';

// Pinned to one revision, so changes to the repository can't break downloads or the list in rocketbox.ts.
const REVISION = '0943055db6ec570bcef9f2c8b41c9e5467c808f9';
const REPO = `https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/${REVISION}/Assets/Avatars`;

export interface RemotePerson { id: string; group: string; type: FigureType; label: string; textures: string[]; mb: number; preview: string }

export function typeOf(group: string, id: string): FigureType {
  return group === 'Children' ? 'child' : /(^|_)Female/.test(id) ? 'female' : 'male';
}
/** Female_Adult_03 → "Woman 3", Business_Male_02 → "Business man 2". */
export function labelOf(group: string, id: string): string {
  const num = Number(id.match(/(\d+)$/)?.[1] ?? 0);
  const female = /(^|_)Female/.test(id);
  if (group === 'Children') return `${female ? 'Girl' : 'Boy'} ${num}`;
  const role = id.replace(/_?(Female|Male|Adult)/g, '').replace(/_?\d+$/, '').replace(/_/g, ' ').trim();
  const who = female ? 'woman' : 'man';
  return `${role ? `${role} ${who}` : who[0].toUpperCase() + who.slice(1)} ${num}`;
}
export const PEOPLE: RemotePerson[] = ROCKETBOX.map(([group, id, textures, mb]) => ({
  id, group, textures, mb, type: typeOf(group, id), label: labelOf(group, id), preview: `${REPO}/${group}/${id}/${id}.png`,
}));

/** A downloaded person: the model, and each texture under its part name ("body", "head", "opacity"…). */
export interface StoredPerson { id: string; fbx: Blob; textures: Record<string, Blob> }
/** m003_glasses_opacity_color.tga → "glasses_opacity"; f204_color.tga → "" (one texture for everything). */
export const partOf = (file: string) => file.replace(/_?color\.tga$/, '').replace(/^[a-z]+\d+_?/i, '');

function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('previs-people', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('people', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((ok, no) => {
    const t = d.transaction('people', mode);
    const req = fn(t.objectStore('people'));
    t.oncomplete = () => { d.close(); ok(req.result); };
    t.onerror = t.onabort = () => { d.close(); no(t.error); };
  });
}
export const getPerson = (id: string) => run<StoredPerson | undefined>('readonly', (s) => s.get(id));
export const installedIds = () => run('readonly', (s) => s.getAllKeys()) as Promise<string[]>;
export const putPerson = (p: StoredPerson) => run('readwrite', (s) => s.put(p));
export const removePerson = (id: string) => run('readwrite', (s) => s.delete(id));

/** The originals are 12–17 MB uncompressed TGA files each; keep a screen-sized copy. */
async function shrink(buf: ArrayBuffer, seeThrough: boolean): Promise<Blob> {
  const img = new TGALoader().parse(buf) as unknown as { data: Uint8Array; width: number; height: number };
  const full = new OffscreenCanvas(img.width, img.height);
  full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const k = Math.min(1, (seeThrough ? 512 : 1024) / Math.max(img.width, img.height));
  const out = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
  out.getContext('2d')!.drawImage(full, 0, 0, out.width, out.height);
  return out.convertToBlob(seeThrough ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.82 });
}

async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`);
  const parts: BlobPart[] = [];
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  return new Blob(parts).arrayBuffer();
}

/** Fetch one person from Microsoft's repository and store them. `progress` gets 0–1. */
export async function downloadPerson(p: RemotePerson, progress: (f: number) => void): Promise<void> {
  const base = `${REPO}/${p.group}/${p.id}`;
  let got = 0;
  const count = (n: number) => { got += n; progress(Math.min(0.99, got / (p.mb * 1e6))); };
  const fbx = new Blob([await fetchBytes(`${base}/Export/${p.id}.fbx`, count)]);
  const textures: Record<string, Blob> = {};
  for (const file of p.textures) textures[partOf(file)] = await shrink(await fetchBytes(`${base}/Textures/${file}`, count), /opacity/.test(file));
  await run('readwrite', (s) => s.put({ id: p.id, fbx, textures } satisfies StoredPerson));
  progress(1);
}
