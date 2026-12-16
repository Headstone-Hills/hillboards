import { describe, expect, it } from 'vitest';
import { fromDataUrl, isBackup, toDataUrl } from './backup.ts';
import { checkProject, emptyProject } from './store.ts';

describe('backup and project files', () => {
  it('keeps file bytes through a data URL', async () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    const back = fromDataUrl(await toDataUrl(new Blob([bytes], { type: 'image/png' })));
    expect(back.type).toBe('image/png');
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(bytes);
  });
  it('tells backups from project files', () => {
    expect(isBackup({ app: 'HillBoards', backup: 1 })).toBe(true);
    expect(isBackup(emptyProject())).toBe(false);
  });
  it('rejects damaged projects', () => {
    expect(() => checkProject(emptyProject())).not.toThrow();
    for (const bad of [null, {}, { version: 1 }, { version: 1, walls: [{ a: [0] }] }, { version: 1, walls: [], figures: 'x' }]) {
      expect(() => checkProject(bad)).toThrow();
    }
  });
});
