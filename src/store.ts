import { getAutosave, putAutosave } from './library.ts';
import { createStore } from 'zustand/vanilla';
import type { Vec2 } from './snap.ts';
import { defaultLook, type Look } from './look.ts';

export type Mode = 'build' | 'cast' | 'camera';

export interface Wall {
  id: string;
  a: Vec2;
  b: Vec2;
  height: number;
  thickness: number;
}

export interface Opening {
  id: string;
  wallId: string;
  /** Distance of the opening's centre from wall end `a`, metres. */
  t: number;
  width: number;
  height: number;
  /** Height of the bottom edge above the floor. */
  sill: number;
  kind: 'door' | 'window';
}

export interface Prop {
  id: string;
  /** Catalog key, or `model:<id>` for an imported GLB. */
  kind: string;
  pos: Vec2;
  rot: number;
  /** Height of the piece's base above the floor, metres (wall and ceiling pieces, or anything set on a surface). */
  y?: number;
  /** Edited size (w, h, d) in metres; absent = the catalog's natural size. */
  size?: [number, number, number];
}

export interface ImportedModel {
  id: string;
  name: string;
  /** GLB/glTF bytes as a data URL so the project file is self-contained. */
  dataUrl: string;
  /** Where it sits: floor (default), on a wall face, or hanging from the ceiling. */
  mount?: 'floor' | 'wall' | 'ceiling';
  /** Floor models turn their back to a nearby wall and sit flush. Default on. */
  snapWall?: boolean;
}

export interface CameraRig {
  /** Ground position (x, z) in metres. */
  pos: Vec2;
  /** Lens height above the floor, metres. */
  height: number;
  /** Compass heading in degrees: 0 looks toward -z, clockwise from above. */
  pan: number;
  /** Degrees, positive looks up. */
  tilt: number;
  /** Degrees, positive rolls clockwise as seen through the lens. */
  roll: number;
  /** Focal length in mm. */
  focal: number;
  sensor: string;
  aspect: string;
}

export const defaultCamera = (): CameraRig => ({ pos: [0, 2.5], height: 1.524, pan: 0, tilt: 0, roll: 0, focal: 35, sensor: 's35', aspect: '16:9' });

export interface Shot {
  id: string;
  name: string;
  note: string;
  /** Lens, sensor, aspect, position and orientation at the time of saving. */
  camera: CameraRig;
  /** Every figure's position and pose at the time of saving. */
  figures: Figure[];
  /** Small PNG data URL for the shot list. */
  thumb: string;
}

/** An imported room scan (e.g. from an iPhone LiDAR app), shown as a backdrop to build and block against. */
export interface RoomScan {
  name: string;
  format: 'glb' | 'obj' | 'usdz';
  /** File bytes as a data URL so the project file is self-contained. */
  dataUrl: string;
  /** Metres per model unit. */
  scale: number;
  /** Rotation about the vertical axis, degrees. */
  rotY: number;
  /** Shift in metres (x, y up, z). */
  offset: [number, number, number];
  /** Editing-view opacity 0..1 (the camera view always shows it solid). */
  opacity: number;
  visible: boolean;
  /** Slice the scan off above this height in metres (to see into a closed room from above). 0 or missing = off. */
  clipY?: number;
  /** Light the scan with the scene's lights. Off (default) shows the lighting baked into the scan's texture. */
  lit?: boolean;
  /** Let the scene's lights shade the scan in the camera view. On unless false. */
  relight?: boolean;
  /** Split the scan into room shell (walls, floor, ceiling) and objects. Default on; off treats it all as one solid. */
  separate?: boolean;
  /** Leave out furniture and clutter, keeping walls, floor and ceiling. Needs walls to have been detected. */
  hideObjects?: boolean;
}

export type LightKind = 'point' | 'spot' | 'directional';

export interface SceneLight {
  id: string;
  kind: LightKind;
  /** Floor position (x, z), metres. */
  pos: Vec2;
  /** Height above the floor, metres. */
  height: number;
  /** Floor point the light points at (spot and directional). */
  aim: Vec2;
  /** Brightness multiplier, 1 = default. */
  intensity: number;
  /** Colour temperature in kelvin. */
  kelvin: number;
  /** Spot cone half-angle, degrees. */
  angle: number;
  /** 0 = hard-edged, 1 = very soft. Missing = 0.35. */
  softness?: number;
  /** A gel over the light, #rrggbb. Missing = none. */
  tint?: string;
}

export type FigureType = 'male' | 'female' | 'child';

export interface Figure {
  id: string;
  type: FigureType;
  /** Which person (see CHARACTERS); absent = the first of this type. */
  model?: string;
  pos: Vec2;
  /** Height of the feet above the floor, metres (standing on a platform, etc.). Default 0. */
  y?: number;
  /** Facing, radians about the vertical axis. */
  rot: number;
  /** Standing height in metres. */
  height: number;
  /** Width multiplier for body build (1 = default). */
  build: number;
  /** Name of the preset the pose started from. */
  preset: string;
  /** A Pose (see pose.ts); null or an old mannequin posture = the preset. */
  pose: unknown | null;
}

export interface CustomPose {
  id: string;
  name: string;
  pose: unknown;
}

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'prop' | 'light';
export type Selection = { type: 'wall' | 'opening' | 'prop' | 'figure' | 'light'; id: string } | null;

/** The serialisable project: every mode edits it, every view reads it. */
export interface Project {
  version: 1;
  units: 'm' | 'ft';
  gridStep: number;
  wallHeight: number;
  walls: Wall[];
  openings: Opening[];
  props: Prop[];
  models: ImportedModel[];
  figures: Figure[];
  customPoses: CustomPose[];
  camera: CameraRig;
  shots: Shot[];
  lights: SceneLight[];
  look: Look;
  scan: RoomScan | null;
}

export const emptyProject = (): Project => ({
  version: 1,
  units: 'ft',
  gridStep: 0.3048, // 1 ft
  wallHeight: 2.7432, // 9 ft
  walls: [],
  openings: [],
  props: [],
  models: [],
  figures: [],
  customPoses: [],
  camera: defaultCamera(),
  shots: [],
  lights: [],
  look: defaultLook(),
  scan: null,
});

interface State {
  mode: Mode;
  snapOn: boolean;
  cutaway: boolean;
  tool: Tool;
  propKind: string;
  selection: Selection;
  project: Project;
  past: Project[];
  future: Project[];
  setMode(m: Mode): void;
  toggleSnap(): void;
  toggleCutaway(): void;
  setTool(t: Tool, propKind?: string): void;
  select(s: Selection): void;
  /** Apply an edit to the project as one undo step. */
  commit(fn: (p: Project) => Project): void;
  /** Change the project live without an undo step (drags, sliders); finish with `commitFrom`. */
  preview(fn: (p: Project) => Project): void;
  /** Record `before` as one undo step after a series of previews. */
  commitFrom(before: Project): void;
  undo(): void;
  redo(): void;
  load(p: Project): void;
}

export const store = createStore<State>((set, get) => ({
  mode: 'build',
  snapOn: true,
  cutaway: true,
  tool: 'select',
  propKind: 'table',
  selection: null,
  project: emptyProject(),
  past: [],
  future: [],
  setMode: (mode) => set({ mode }),
  toggleSnap: () => set((s) => ({ snapOn: !s.snapOn })),
  toggleCutaway: () => set((s) => ({ cutaway: !s.cutaway })),
  setTool: (tool, propKind) => set((s) => ({ tool, propKind: propKind ?? s.propKind, selection: null })),
  select: (selection) => set({ selection }),
  commit(fn) {
    const { project, past } = get();
    set({ project: fn(project), past: [...past.slice(-99), project], future: [], selection: null });
  },
  preview(fn) {
    set({ project: fn(get().project) });
  },
  commitFrom(before) {
    const { past } = get();
    set({ past: [...past.slice(-99), before], future: [] });
  },
  undo() {
    const { past, project, future } = get();
    if (!past.length) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future] });
  },
  redo() {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1) });
  },
  load: (p) => {
    const base = emptyProject();
    const units = p.units === 'ft' ? {} : { units: 'ft' as const, gridStep: base.gridStep }; // projects from the metric build
    set({ project: { ...base, ...p, ...units, look: { ...base.look, ...(p.look ?? {}) } }, past: [], future: [], selection: null });
  },
}));

/** Turns parsed JSON into a project, or throws: a damaged file must not get into the autosave. */
export function checkProject(x: unknown): Project {
  const p = x as Partial<Project> | null;
  const lists = ['walls', 'openings', 'props', 'models', 'figures', 'customPoses', 'shots', 'lights'] as const;
  const point = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n));
  if (!p || p.version !== 1 || !Array.isArray(p.walls) || lists.some((k) => p[k] !== undefined && !Array.isArray(p[k]))
    || p.walls.some((w) => !point(w?.a) || !point(w?.b))) throw new Error('Not a HillBoards project.');
  return p as Project;
}

// The key keeps the app's working name so that existing saved work is still found.
const KEY = 'previs.autosave';
const BIG = 'previs.autosave.big'; // set when the autosave is too large for localStorage
export function startAutosave(onProblem: (message: string) => void = () => {}): void {
  const read = (raw: unknown) => {
    try { store.getState().load(checkProject(raw)); } catch (e) { console.warn('Ignored a damaged autosave', e); }
  };
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try { read(JSON.parse(raw)); } catch { /* ignore corrupt autosave */ }
  } else if (localStorage.getItem(BIG)) {
    const before = store.getState().project;
    getAutosave().then((p) => { if (p && store.getState().project === before) read(p); })
      .catch(() => onProblem('Your last session could not be read back.'));
  }
  let t: number | undefined;
  let pending: Project | null = null;
  const flush = () => {
    clearTimeout(t);
    const p = pending;
    if (!p) return;
    pending = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
      localStorage.removeItem(BIG);
    } catch {
      putAutosave(p).then(() => { localStorage.removeItem(KEY); localStorage.setItem(BIG, '1'); })
        .catch(() => onProblem('Could not autosave: this browser is out of storage. Use Save to keep a file.'));
    }
  };
  store.subscribe((s, prev) => {
    if (s.project === prev.project) return;
    pending = s.project;
    clearTimeout(t);
    t = window.setTimeout(flush, 400);
  });
  addEventListener('pagehide', flush);
}
