import { describe, expect, it } from 'vitest';
import { isEmptyProject, roomName, uniqueName } from './library.ts';
import { emptyProject } from './store.ts';

describe('room library helpers', () => {
  it('treats a fresh project as empty and any content as worth saving', () => {
    const p = emptyProject();
    expect(isEmptyProject(p)).toBe(true);
    expect(isEmptyProject({ ...p, walls: [{ id: 'w', a: [0, 0], b: [1, 0], height: 2.8, thickness: 0.15 }] })).toBe(false);
    expect(isEmptyProject({ ...p, lights: [{ id: 'l', kind: 'point', pos: [0, 0], height: 2, aim: [0, 0], intensity: 1, kelvin: 3200, angle: 30 }] })).toBe(false);
    expect(isEmptyProject({ ...p, scan: { name: 's', format: 'glb', dataUrl: '', scale: 1, rotY: 0, offset: [0, 0, 0], opacity: 1, visible: true } })).toBe(false);
  });
  it('names rooms by local date and time', () => {
    expect(roomName(new Date(2026, 11, 15, 9, 5))).toBe('Room 2026-12-15 09:05');
  });
  it('adds a number when a name is taken', () => {
    expect(uniqueName('Room A', [])).toBe('Room A');
    expect(uniqueName('Room A', ['Room A'])).toBe('Room A (2)');
    expect(uniqueName('Room A', ['Room A', 'Room A (2)'])).toBe('Room A (3)');
  });
});
