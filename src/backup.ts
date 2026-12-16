/** One file holding everything this browser keeps: the open project, saved rooms and downloaded people. */
import { listRooms, saveRoom, type SavedRoom } from './library.ts';
import { getPerson, installedIds, putPerson } from './people.ts';
import { checkProject, type Project } from './store.ts';

export interface Backup {
  app: 'HillBoards';
  backup: 1;
  project: Project;
  currentRoom: string | null;
  rooms: SavedRoom[];
  /** Files are data URLs. */
  people: { id: string; fbx: string; textures: Record<string, string> }[];
}

export const isBackup = (x: unknown): x is Backup => (x as Backup | null)?.app === 'HillBoards' && (x as Backup).backup === 1;

export async function toDataUrl(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${b.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}
export function fromDataUrl(url: string): Blob {
  const m = /^data:([^;,]*);base64,(.*)$/s.exec(url);
  if (!m) throw new Error('The backup is damaged.');
  return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
}

export async function backupJson(project: Project, currentRoom: string | null): Promise<string> {
  const people: Backup['people'] = [];
  for (const id of await installedIds()) {
    const p = await getPerson(id);
    if (!p) continue;
    const textures: Record<string, string> = {};
    for (const [part, blob] of Object.entries(p.textures)) textures[part] = await toDataUrl(blob);
    people.push({ id, fbx: await toDataUrl(p.fbx), textures });
  }
  return JSON.stringify({ app: 'HillBoards', backup: 1, project, currentRoom, rooms: await listRooms(), people } satisfies Backup);
}

/** Check the whole file first, then add its rooms and people. Returns the project to open. */
export async function restoreBackup(b: Backup): Promise<Project> {
  const project = checkProject(b.project);
  for (const r of b.rooms) checkProject(r.project);
  const people = b.people.map((p) => ({
    id: p.id, fbx: fromDataUrl(p.fbx),
    textures: Object.fromEntries(Object.entries(p.textures).map(([part, url]) => [part, fromDataUrl(url)])),
  }));
  for (const r of b.rooms) await saveRoom({ ...r, thumb: /^data:image\//.test(r.thumb) ? r.thumb : '' });
  for (const p of people) await putPerson(p);
  return project;
}
