import type { Project } from './store.ts';

/** A room kept in the browser's own database so "New room" never loses work. */
export interface SavedRoom {
  id: string;
  name: string;
  savedAt: number;
  /** Small JPEG data URL of the view when it was saved. */
  thumb: string;
  project: Project;
}

/** Nothing worth saving: no walls, props, figures, lights, shots or scan. */
export function isEmptyProject(p: Project): boolean {
  return !p.walls.length && !p.props.length && !p.figures.length && !p.lights.length && !p.shots.length && !p.scan;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Default name for an auto-saved room, e.g. "Room 2026-12-15 10:42". */
export function roomName(d: Date): string {
  return `Room ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `base`, or `base (2)`, `base (3)`… if that name is already taken. */
export function uniqueName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

/** Autosave overflow lives in its own database so the rooms one needs no upgrade. */
function autosave<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('previs-autosave', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('project');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction('project', mode);
      const req = fn(tx.objectStore('project'));
      tx.oncomplete = () => { db.close(); res(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
    };
  });
}
export const putAutosave = (p: Project) => autosave('readwrite', (s) => s.put(p, 'current'));
export const getAutosave = () => autosave<Project | undefined>('readonly', (s) => s.get('current'));

const DB = 'previs', STORE = 'rooms';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); res(req.result); };
    tx.onerror = () => { db.close(); rej(tx.error); };
    tx.onabort = () => { db.close(); rej(tx.error); };
  });
}
export const saveRoom = (r: SavedRoom) => run('readwrite', (s) => s.put(r));
export const getRoom = (id: string) => run<SavedRoom | undefined>('readonly', (s) => s.get(id));
export const deleteRoom = (id: string) => run('readwrite', (s) => s.delete(id));
/** Newest first. */
export async function listRooms(): Promise<SavedRoom[]> {
  const all = await run<SavedRoom[]>('readonly', (s) => s.getAll());
  return all.sort((a, b) => b.savedAt - a.savedAt);
}
