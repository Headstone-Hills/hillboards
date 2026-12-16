import './style.css';
import { iconButton, type IconName } from './icons.ts';
import { toast } from './toast.ts';
import { fmtFt, fromFt, ftValue } from './units.ts';
import * as THREE from 'three';
import { backupJson, isBackup, restoreBackup, type Backup } from './backup.ts';
import { DESKTOP, buildHelp } from './help.ts';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { deleteRoom, getRoom, isEmptyProject, listRooms, roomName, saveRoom, uniqueName, type SavedRoom } from './library.ts';
import { CEILING, FLOOR, OBJECT, WALL0, segmentRoom } from './segment.ts';
import { footprint, medianColour } from './scanpatch.ts';
import { pickFile, readDataUrl } from './pickfile.ts';
import { turnAbout } from './turn.ts';
import { alignScan } from './scanalign.ts';
import { DEFAULT_INFO, SHOT_INFO, shotFacts, type InfoKey } from './shotinfo.ts';
import { PREFABS, PREFAB_TYPES, buildPrefab, placePieces, type Prefab } from './prefabs.ts';
import { matches } from './search.ts';
import { MIN_TILT, aimAngles, aimPoint } from './lightaim.ts';
import { bindPointer, watchLayout } from './touch.ts';
import { guessScanScale, rescaleToLength, scanFormatOf } from './scan.ts';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { store, checkProject, startAutosave, type CameraRig, type Figure, type LightKind, type RoomScan, type SceneLight, type Shot, type FigureType, type Mode, type Project, type Tool, type Wall, type Opening } from './store.ts';
import { CHARACTERS, DEFAULT_HEIGHT, FigureView, HEIGHT_RANGE, PRESETS, characterById, characterOf, forgetCharacter, presetPose } from './figures.ts';
import { PEOPLE, downloadPerson, installedIds, removePerson } from './people.ts';
import { JOINTS, PoseHandles, jointAngles, setJointAngles, sliderJointFor } from './posing.ts';
import { clonePose, type JointKey } from './pose.ts';
import { ASPECTS, PRIMES, SENSORS, aspectRatio, fieldOfView, frameSize, sensorById } from './lens.ts';
import { RigMarker, applyRig, panDirection, panToward } from './camerarig.ts';
import { emptyProject } from './store.ts';
import { LookPipeline } from './pipeline.ts';
import { APERTURES, ISOS, SHUTTERS, exposureGain, kelvinToRgb, stopsFromReference, type Look } from './look.ts';
import { duplicateShot, moveItem, shotFileName, shotListCsv, shotNumber, zipStore } from './shots.ts';
import { snapPoint, snapToGrid, type Vec2 } from './snap.ts';
import { OPENING_DEFAULTS, clampT, fitOpening, nearestWall, overlaps, wallLength } from './openings.ts';
import { CATALOG, catalogEntry, loadFurniture, mountOf, naturalSize, type Category, type Mount } from './catalog.ts';
import { ceilingY, snapBackToWall, wallMountPlacement, type Size3 } from './furniture.ts';

startAutosave((m) => toast(m, { error: true }));

const canvas = document.getElementById('view') as HTMLCanvasElement;
const status = document.getElementById('status')!;
function startRenderer(): THREE.WebGLRenderer {
  try { return new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    document.body.replaceChildren(Object.assign(document.createElement('p'), { id: 'no-webgl',
      textContent: 'HillBoards needs 3D graphics (WebGL), which this browser could not start. Turn on hardware acceleration, or try a current Chrome, Edge, Safari or Firefox. Your saved work is untouched.' }));
    throw e;
  }
}
const renderer = startRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1d21);
const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
cam.position.set(6, 7, 8);
const controls = new OrbitControls(cam, canvas);
controls.mouseButtons = { LEFT: -1 as THREE.MOUSE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
controls.enableDamping = true;
controls.dampingFactor = 0.12;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.6);
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(5, 10, 4);
// Dim fill used instead of the editing lights when the project has its own lights.
const fill = new THREE.HemisphereLight(0xffffff, 0x202020, 0.18);
fill.visible = false;
const userLights = new THREE.Group();
userLights.visible = false; // only lit in the camera's view
const lightGizmos = new THREE.Group();
scene.add(hemi, sun, fill, userLights, lightGizmos);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
scene.add(ground);
let grid: THREE.GridHelper | null = null;
let gridFor = 0;
function rebuildGrid(step: number) {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  grid = new THREE.GridHelper(step * 132, 132, 0x555a63, 0x33373d);
  gridFor = step;
  scene.add(grid);
}

// ---------- Scene build from project ----------
const wallGroup = new THREE.Group();
const propGroup = new THREE.Group();
const figGroup = new THREE.Group();
scene.add(wallGroup, propGroup, figGroup);
const figViews = new Map<string, FigureView>();
const handles = new PoseHandles();
scene.add(handles.group);
let sliderJoint: JointKey = 'r_arm';

/** Show pose handles on the selected figure while in Cast mode. */
function syncHandles() {
  const s = store.getState();
  const sel = s.selection;
  handles.attach(s.mode === 'cast' && sel?.type === 'figure' ? figViews.get(sel.id) ?? null : null);
}

function syncFigures(p: Project) {
  const ids = new Set(p.figures.map((f) => f.id));
  for (const [id, v] of figViews) if (!ids.has(id)) { figGroup.remove(v); figViews.delete(id); }
  for (const f of p.figures) {
    const v = figViews.get(f.id);
    if (!v) { const nv = new FigureView(f); figViews.set(f.id, nv); figGroup.add(nv); }
    else if (v.data !== f) v.apply(f);
  }
}
const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc });
const paneMat = new THREE.MeshStandardMaterial({ color: 0x9cc7e8, transparent: true, opacity: 0.35 });
const pickMat = new THREE.MeshBasicMaterial({ visible: false });

// ----- Cut-away walls stay faintly visible -----
const CUT_OPACITY = 0.15;
const faded = new WeakMap<THREE.Material, THREE.Material>();
function fadedCopy(src: THREE.Material): THREE.Material {
  if (src === pickMat) return src;
  let m = faded.get(src);
  if (!m) { m = src.clone(); m.transparent = true; m.depthWrite = false; faded.set(src, m); }
  m.opacity = Math.min(src.opacity, CUT_OPACITY);
  m.clippingPlanes = src.clippingPlanes;
  return m;
}
/** Fade a mesh, or put its own material back. */
function fadeMesh(mesh: THREE.Mesh, cut: boolean) {
  const u = mesh.userData;
  if (mesh.material === u.faded) { if (cut) return; mesh.material = u.solid; mesh.castShadow = u.shadow; return; }
  if (!cut) return;
  u.solid = mesh.material; u.shadow = mesh.castShadow;
  u.faded = Array.isArray(mesh.material) ? mesh.material.map(fadedCopy) : fadedCopy(mesh.material);
  mesh.material = u.faded; mesh.castShadow = false;
}
/** A cut wall is see-through, and clicks and furniture go past it. */
function setCut(wall: THREE.Object3D, cut: boolean) {
  wall.userData.cut = cut;
  wall.traverse((o) => { if ((o as THREE.Mesh).isMesh) fadeMesh(o as THREE.Mesh, cut); });
}

interface Frame extends THREE.Group { userData: { wall: Wall; mid: THREE.Vector3; normal: THREE.Vector3; cut?: boolean } }
let frames: Frame[] = [];

function disposeChildren(g: THREE.Group) {
  for (const c of [...g.children]) {
    g.remove(c);
    c.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry && o.userData.ownGeo) o.geometry.dispose(); });
  }
}

function wallFrame(w: Wall, p: Project): Frame {
  const len = wallLength(w);
  const th = w.thickness;
  const half = (len + th) / 2;
  const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(half, w.height), new THREE.Vector2(-half, w.height)]);
  const ops = p.openings.filter((o) => o.wallId === w.id);
  for (const o of ops) {
    const x0 = o.t - len / 2 - o.width / 2, x1 = x0 + o.width;
    const y0 = o.sill, y1 = Math.min(o.sill + o.height, w.height - 0.02);
    const hole = new THREE.Path([new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1)]);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false }).translate(0, 0, -th / 2);
  const mesh = new THREE.Mesh(geo, wallMat);
  mesh.userData = { ownGeo: true, pick: { type: 'wall', id: w.id } };
  mesh.castShadow = true; mesh.receiveShadow = true;
  const f = new THREE.Group() as Frame;
  f.add(mesh);
  for (const o of ops) {
    const y1 = Math.min(o.sill + o.height, w.height - 0.02);
    const h = y1 - o.sill;
    const cx = o.t - len / 2, cy = o.sill + h / 2;
    const pickBox = new THREE.Mesh(new THREE.BoxGeometry(o.width, h, th + 0.04), pickMat);
    pickBox.position.set(cx, cy, 0);
    pickBox.userData = { ownGeo: true, pick: { type: 'opening', id: o.id } };
    f.add(pickBox);
    if (o.kind === 'window') {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(o.width, h), paneMat);
      pane.position.set(cx, cy, 0);
      pane.userData = { ownGeo: true };
      f.add(pane);
    }
  }
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  f.position.set((w.a[0] + w.b[0]) / 2, 0, (w.a[1] + w.b[1]) / 2);
  f.rotation.y = -Math.atan2(dz, dx);
  f.userData = { wall: w, mid: f.position.clone(), normal: new THREE.Vector3() };
  return f;
}

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Object3D>>();
/** Natural size (w, h, d) of each imported model, known once it has loaded. */
const modelSizes = new Map<string, Size3>();
const modelOf = (kind: string) => (kind.startsWith('model:') ? store.getState().project.models.find((m) => m.id === kind.slice(6)) : undefined);
const kindMount = (kind: string): Mount => (catalogEntry(kind) ? mountOf(kind) : modelOf(kind)?.mount ?? 'floor');
const kindBackToWall = (kind: string) => (catalogEntry(kind) ? !!catalogEntry(kind)!.backToWall : modelOf(kind)?.snapWall !== false);
/** Natural size of a catalog piece or loaded model; null while a model is still loading. */
const naturalOf = (kind: string): Size3 | null => (catalogEntry(kind) ? naturalSize(kind) : modelSizes.get(kind.slice(6)) ?? null);
function loadModel(id: string, dataUrl: string): Promise<THREE.Object3D> {
  let pr = modelCache.get(id);
  if (!pr) {
    pr = fetch(dataUrl).then((r) => r.arrayBuffer()).then((buf) => new Promise<THREE.Object3D>((res, rej) => {
      loader.parse(buf, '', (g) => {
        const obj = g.scene;
        const box = new THREE.Box3().setFromObject(obj);
        const c = box.getCenter(new THREE.Vector3());
        obj.position.set(-c.x, -box.min.y, -c.z); // centred on x/z, standing on the floor, true scale
        const holder = new THREE.Group();
        holder.add(obj);
        const sz = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
        modelSizes.set(id, [Math.max(sz.x, 0.01), Math.max(sz.y, 0.01), Math.max(sz.z, 0.01)]);
        res(holder);
      }, rej);
    }));
    modelCache.set(id, pr);
  }
  return pr;
}

function buildProp(kind: string, p: Project): THREE.Object3D {
  if (kind.startsWith('model:')) {
    const id = kind.slice(6);
    const holder = new THREE.Group();
    const m = p.models.find((x) => x.id === id);
    if (m) {
      const known = modelSizes.has(id);
      loadModel(id, m.dataUrl).then((o) => { holder.add(o.clone(true)); if (!known) rebuildScene(store.getState().project); }).catch(() => {});
    }
    return holder;
  }
  return (catalogEntry(kind) ?? CATALOG.find((c) => c.key === 'table')!).build();
}

/** Stretch a catalog piece from its natural size to an edited one. */
function applyPropSize(o: THREE.Object3D, kind: string, size?: Size3) {
  const n = naturalOf(kind);
  if (!size || !n) { o.scale.set(1, 1, 1); return; }
  o.scale.set(size[0] / n[0], size[1] / n[1], size[2] / n[2]);
}

function rebuildScene(p: Project) {
  if (gridFor !== p.gridStep) rebuildGrid(p.gridStep);
  disposeChildren(wallGroup);
  frames = p.walls.filter((w) => wallLength(w) > 1e-4).map((w) => wallFrame(w, p));
  frames.forEach((f) => wallGroup.add(f));
  // Outward normals point away from the centroid of all walls, for cutaway.
  const cen = new THREE.Vector3();
  frames.forEach((f) => cen.add(f.userData.mid));
  cen.divideScalar(Math.max(1, frames.length));
  frames.forEach((f) => {
    const w = f.userData.wall;
    const n = new THREE.Vector3(-(w.b[1] - w.a[1]), 0, w.b[0] - w.a[0]).normalize();
    if (n.dot(f.userData.mid.clone().sub(cen)) < 0) n.negate();
    f.userData.normal.copy(n);
  });
  disposeChildren(propGroup);
  for (const pr of p.props) {
    const o = buildProp(pr.kind, p);
    o.position.set(pr.pos[0], pr.y ?? 0, pr.pos[1]);
    o.rotation.y = pr.rot;
    applyPropSize(o, pr.kind, pr.size);
    o.userData.pick = { type: 'prop', id: pr.id };
    o.traverse((c) => { c.userData.propRoot = o; if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    propGroup.add(o);
  }
  syncFigures(p);
  updateHighlight();
}

/** Within this many degrees of straight-down every wall stays visible; tilt past it and the walls nearest the camera hide. */
const CUTAWAY_MIN_TILT_DEG = 30;
function applyCutaway() {
  const tilt = (controls.getPolarAngle() * 180) / Math.PI; // degrees off straight-down
  const on = store.getState().cutaway && frames.length >= 3 && tilt >= CUTAWAY_MIN_TILT_DEG;
  for (const f of frames) {
    const toCam = cam.position.clone().sub(f.userData.mid);
    setCut(f, on && f.userData.normal.dot(toCam) > 0); // fade walls the camera is outside of
  }
}

// ---------- Selection highlight ----------
let helper: THREE.BoxHelper | null = null;
function updateHighlight() {
  if (helper) { scene.remove(helper); helper.geometry.dispose(); helper = null; }
  const sel = store.getState().selection;
  if (!sel) return;
  let target: THREE.Object3D | undefined;
  if (sel.type === 'light') target = lightBodies.get(sel.id);
  else if (sel.type === 'figure') target = figViews.get(sel.id);
  else if (sel.type === 'prop') target = propGroup.children.find((c) => c.userData.pick?.id === sel.id);
  else for (const f of frames) f.traverse((o) => { if (o.userData.pick?.id === sel.id) target = o; });
  if (!target) return;
  helper = new THREE.BoxHelper(target, 0xffc83d);
  scene.add(helper);
}

// ---------- Pointer helpers ----------
const ray = new THREE.Raycaster();
function setRay(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
}
function groundPoint(e: PointerEvent): Vec2 | null {
  setRay(e);
  const hit = ray.intersectObject(ground)[0];
  return hit ? [hit.point.x, hit.point.z] : null;
}
function snapped(raw: Vec2): Vec2 {
  const { project, snapOn } = store.getState();
  return snapPoint(raw, project.walls, project.gridStep, 0.25, snapOn);
}
function pickObject(e: PointerEvent): { type: 'wall' | 'opening' | 'prop' | 'light'; id: string; part?: string } | null {
  setRay(e);
  const hits = ray.intersectObjects([wallGroup, propGroup, lightGizmos], true);
  for (const h of hits) {
    let o: THREE.Object3D | null = h.object;
    let visible = true;
    while (o) { if (!o.visible || o.userData.cut) visible = false; o = o.parent; }
    if (!visible) continue;
    const root = h.object.userData.propRoot as THREE.Object3D | undefined;
    const pick = (root ?? h.object).userData.pick;
    if (pick) return pick;
  }
  return null;
}

// ---------- Tools ----------
let start: Vec2 | null = null;
let cursor: Vec2 = [0, 0];
let ghostRot = 0;
let ghost: THREE.Object3D | null = null;
let ghostKey = '';
const preview = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x5b8ff0 }));
preview.visible = false;
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0x5b8ff0 }));
/** Size the next door or window will be placed at, changed in the tool panel. */
const nextOpening = { door: { ...OPENING_DEFAULTS.door } as { width: number; height: number; sill: number }, window: { ...OPENING_DEFAULTS.window } as { width: number; height: number; sill: number } };
/** The same size, trimmed to sit under the top of this wall. */
function underWall(d: { width: number; height: number; sill: number }, w: Wall) {
  const height = Math.min(d.height, w.height - 0.02);
  return { width: d.width, height, sill: Math.max(0, Math.min(d.sill, w.height - 0.02 - height)) };
}
/** A length in feet: a slider for judging by eye and a box for exact figures. Values in and out are metres. */
function lengthRow(label: string, title: string, value: number, min: number, max: number, live: (m: number) => void, done: (m: number) => void) {
  const lab = el('label', `${label} ft `, { className: 'pos-row len-row', title });
  const r = el('input', '', { type: 'range', min: String(Math.floor(ftValue(min) * 20) / 20), max: String(Math.ceil(ftValue(Math.max(max, value)) * 20) / 20), step: '0.05', ariaLabel: title });
  const box = el('input', '', { type: 'number', step: '0.25' });
  r.value = box.value = String(Math.round(ftValue(value) * 100) / 100);
  r.addEventListener('input', () => { box.value = r.value; live(fromFt(Number(r.value))); });
  r.addEventListener('change', () => done(fromFt(Number(r.value))));
  box.addEventListener('change', () => { const n = Number(box.value); if (box.value !== '' && Number.isFinite(n) && (min < 0 || n >= 0)) done(fromFt(n)); });
  lab.append(r, box);
  return lab;
}
/** Give a number box a slider that drives it. The box's own change handler still does the work. */
function withSlider(box: HTMLInputElement, min: number, max: number, step = 0.05) {
  const lab = box.parentElement!, now = Number(box.value);
  const r = el('input', '', { type: 'range', min: String(Math.min(min, Math.floor(now))), max: String(Math.max(max, Math.ceil(now))), step: String(step), ariaLabel: lab.textContent!.trim() });
  r.value = box.value;
  r.addEventListener('input', () => { box.value = r.value; });
  r.addEventListener('change', () => box.dispatchEvent(new Event('change')));
  box.addEventListener('change', () => { r.value = box.value; });
  box.before(r);
  lab.classList.add('len-row');
}
const openingGhost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x5b8ff0, transparent: true, opacity: 0.5 }));
openingGhost.visible = false;
scene.add(preview, dot, openingGhost);
let openingTarget: { wall: Wall; t: number; ok: boolean } | null = null;

function hideGhosts() {
  preview.visible = false; dot.visible = false; openingGhost.visible = false;
  if (ghost) { scene.remove(ghost); ghost = null; ghostKey = ''; }
}

function updateTool() {
  const s = store.getState();
  hideGhosts();
  if (s.mode !== 'build') return;
  if (s.tool === 'wall') {
    dot.visible = true;
    dot.position.set(cursor[0], 0.05, cursor[1]);
    if (start) {
      preview.geometry.setFromPoints([new THREE.Vector3(start[0], 0.05, start[1]), new THREE.Vector3(cursor[0], 0.05, cursor[1])]);
      preview.visible = true;
      status.textContent = `Length ${fmtFt(Math.hypot(cursor[0] - start[0], cursor[1] - start[1]))} · height ${fmtFt(s.project.wallHeight)} · click to place, Esc to finish`;
    } else status.textContent = 'Click the floor to start a wall · right-drag pans · wheel zooms';
  } else if (s.tool === 'door' || s.tool === 'window') {
    let d = nextOpening[s.tool];
    openingTarget = null;
    const hit = nearestWall(cursor, s.project.walls);
    if (hit) {
      d = underWall(d, hit.wall);
      const t = clampT(hit.t, d.width, wallLength(hit.wall));
      if (t !== null) {
        const ok = !overlaps(t, d.width, hit.wall.id, s.project.openings);
        openingTarget = { wall: hit.wall, t, ok };
        const w = hit.wall, len = wallLength(w);
        const ux = (w.b[0] - w.a[0]) / len, uz = (w.b[1] - w.a[1]) / len;
        openingGhost.visible = true;
        openingGhost.scale.set(d.width, d.height, w.thickness + 0.06);
        openingGhost.position.set(w.a[0] + ux * t, d.sill + d.height / 2, w.a[1] + uz * t);
        openingGhost.rotation.y = -Math.atan2(uz, ux);
        (openingGhost.material as THREE.MeshBasicMaterial).color.set(ok ? 0x5b8ff0 : 0xd45b5b);
      }
    }
    status.textContent = `${s.tool === 'door' ? 'Door' : 'Window'}: hover a wall and click to place`;
  } else if (s.tool === 'prop') {
    const key = s.propKind;
    if (ghostKey !== key) {
      if (ghost) scene.remove(ghost);
      ghost = buildProp(key, s.project);
      ghostKey = key;
      scene.add(ghost);
    }
    const pl = propPlacement, mount = kindMount(key);
    ghost!.visible = !!pl;
    if (pl) { ghost!.position.set(pl.pos[0], pl.y, pl.pos[1]); ghost!.rotation.y = pl.fixedRot ? pl.rot : ghostRot; }
    status.textContent = mount === 'wall' ? 'Hover a wall and click to hang it there · click again to add more · Esc or Select when done'
      : mount === 'ceiling' ? 'Click to place it on the ceiling · R rotates'
      : 'Click to place (it sits on the floor and snaps flush to a nearby wall) · R rotates · Select when done';
  } else if (s.tool === 'light') {
    dot.visible = true;
    dot.position.set(cursor[0], 0.05, cursor[1]);
    status.textContent = 'Light: click the floor to place it · then drag it (or its white aim ring) in Select, or in the Camera mode top-down view';
  } else {
    status.textContent = 'Click to select · drag to move · drag empty space to turn the view · right-drag pans';
  }
}

// ---------- Furniture placement: floor, wall and ceiling pieces find their own surface ----------
interface Placement { pos: Vec2; y: number; rot: number; /** rotation decided by a wall, not by R */ fixedRot: boolean }
let propPlacement: Placement | null = null;
const wallTop = () => {
  const p = store.getState().project;
  if (p.walls.length) return Math.max(...p.walls.map((w) => w.height));
  if (p.scan && scanInfo.ceilingM !== null) return scanInfo.ceilingM + p.scan.offset[1]; // a scanned room's own ceiling
  return p.wallHeight;
};
/** Drawn walls plus the walls found in the room scan, in world space, for furniture to push up against. */
function snapWalls() {
  const runs = store.getState().project.walls.map((w) => ({ a: w.a, b: w.b, thickness: w.thickness }));
  if (!scanGroup.visible) return runs;
  scanGroup.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const w = (p: Vec2): Vec2 => { v.set(p[0], 0, p[1]).applyMatrix4(scanGroup.matrixWorld); return [v.x, v.z]; };
  for (const r of scanWallRuns) runs.push({ a: w(r.a), b: w(r.b), thickness: 0 });
  return runs;
}
const isShown = (o: THREE.Object3D | null) => { while (o) { if (!o.visible || o.userData.cut) return false; o = o.parent; } return true; };
function placeAt(e: { clientX: number; clientY: number }, kind: string, size: Size3, rot: number, raw0?: Vec2): Placement | null {
  const s = store.getState();
  const mount = kindMount(kind);
  if (mount === 'wall') {
    setRay(e as PointerEvent);
    const scanWalls = scanGroup.visible ? scanParts.filter((p) => p.kind === 'wall').map((p) => p.mesh) : [];
    for (const h of ray.intersectObjects([wallGroup, ...scanWalls], true)) {
      if (!isShown(h.object) || !h.face) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(ray.ray.direction) > 0) n.negate(); // scan surfaces are double-sided: face the viewer
      if (Math.abs(n.y) > 0.5) continue;
      return { ...wallMountPlacement([h.point.x, h.point.y, h.point.z], [n.x, n.z], size, wallTop()), fixedRot: true };
    }
    return null;
  }
  const raw = raw0 ?? groundPoint(e as PointerEvent);
  if (!raw) return null;
  const half = s.project.gridStep / 2;
  let pos: Vec2 = s.snapOn ? [snapToGrid(raw[0], half), snapToGrid(raw[1], half)] : raw;
  let r = rot, fixed = false;
  if (mount === 'floor' && kindBackToWall(kind)) {
    const w = snapBackToWall(raw, size, snapWalls());
    if (w) { pos = w.pos; r = w.rot; fixed = true; }
  }
  return { pos, y: mount === 'ceiling' ? ceilingY(wallTop(), size) : 0, rot: r, fixedRot: fixed };
}
const sizeOfKind = (kind: string): Size3 => (naturalOf(kind) ?? [1, 1, 1]);

let dragKind = ''; // furniture card being dragged from the library
let drag: { id: string; kind: string; size: Size3; obj: THREE.Object3D; offset: Vec2; moved: boolean } | null = null;

function hover(e: PointerEvent) {
  const s = store.getState();
  if (lightDrag) return moveLight(e);
  if (s.mode === 'cast') return castMove(e);
  if (s.mode === 'camera') return cameraMove(e);
  if (s.mode !== 'build') return;
  const raw = groundPoint(e);
  if (!raw) return;
  if (drag) {
    const p = s.snapOn ? [snapToGrid(raw[0] - drag.offset[0], s.project.gridStep / 2), snapToGrid(raw[1] - drag.offset[1], s.project.gridStep / 2)] : [raw[0] - drag.offset[0], raw[1] - drag.offset[1]];
    const mount = kindMount(drag.kind);
    if (mount === 'wall') {
      const pl = placeAt(e, drag.kind, drag.size, drag.obj.rotation.y);
      if (pl) { drag.obj.position.set(pl.pos[0], pl.y, pl.pos[1]); drag.obj.rotation.y = pl.rot; }
    } else {
      let q: Vec2 = [p[0], p[1]];
      if (mount === 'floor' && kindBackToWall(drag.kind)) {
        const w = snapBackToWall([raw[0] - drag.offset[0], raw[1] - drag.offset[1]], drag.size, snapWalls());
        if (w) { q = w.pos; drag.obj.rotation.y = w.rot; }
      }
      drag.obj.position.set(q[0], mount === 'ceiling' ? drag.obj.position.y : drag.obj.position.y, q[1]);
    }
    drag.moved = true;
    updateHighlight();
    return;
  }
  if (s.tool === 'prop') propPlacement = placeAt(e, s.propKind, sizeOfKind(s.propKind), ghostRot, raw);
  cursor = s.tool === 'wall' || s.tool === 'light' ? snapped(raw) : s.tool === 'prop' ? (s.snapOn ? [snapToGrid(raw[0], s.project.gridStep / 2), snapToGrid(raw[1], s.project.gridStep / 2)] : raw) : raw;
  updateTool();
}

function press(e: PointerEvent) {
  pressTool(e);
  if (holding()) controls.enabled = false;
}
function pressTool(e: PointerEvent) {
  const s = store.getState();
  if (document.body.classList.contains('menu-open')) return; // that press only closes the menu
  if (s.mode === 'cast') return castDown(e);
  if (s.mode === 'camera') return cameraDown(e);
  if (s.mode !== 'build' || e.button !== 0) return;
  const raw = groundPoint(e);
  if (s.tool === 'wall' && raw) {
    const p = snapped(raw);
    if (!start) { start = p; updateTool(); return; }
    if (p[0] === start[0] && p[1] === start[1]) return;
    const a = start, b = p;
    s.commit((pr) => ({ ...pr, walls: [...pr.walls, { id: crypto.randomUUID(), a, b, height: pr.wallHeight, thickness: fromFt(0.5) }] }));
    start = p;
    updateTool();
  } else if ((s.tool === 'door' || s.tool === 'window') && pickObject(e)?.type === 'opening') {
    // pressing on one that is already there is for changing it
    const id = pickObject(e)!.id;
    s.setTool('select');
    s.select({ type: 'opening', id });
  } else if ((s.tool === 'door' || s.tool === 'window') && openingTarget?.ok) {
    const { wall, t } = openingTarget;
    const d = underWall(nextOpening[s.tool], wall);
    const kind = s.tool;
    s.commit((pr) => ({ ...pr, openings: [...pr.openings, { id: crypto.randomUUID(), wallId: wall.id, t, kind, ...d }] }));
  } else if (s.tool === 'prop' && raw) {
    const kind = s.propKind;
    const pl = placeAt(e, kind, sizeOfKind(kind), ghostRot, raw);
    if (!pl) return;
    const prop = { id: crypto.randomUUID(), kind, pos: pl.pos, rot: pl.fixedRot ? pl.rot : ghostRot, ...(pl.y ? { y: pl.y } : {}) };
    s.commit((pr) => ({ ...pr, props: [...pr.props, prop] }));
    // One click places one piece and leaves it selected, ready to move or resize.
    s.setTool('select');
    s.select({ type: 'prop', id: prop.id });
  } else if (s.tool === 'light' && raw) {
    const l = newLight(lightKind, snapped(raw));
    s.commit((pr) => ({ ...pr, lights: [...pr.lights, l] }));
    s.select({ type: 'light', id: l.id });
    s.setTool('select');
    s.select({ type: 'light', id: l.id });
  } else if (s.tool === 'select') {
    const hit = pickUnder(e);
    s.select(hit ? { type: hit.type, id: hit.id } : null);
    if (hit?.type === 'light' && raw) lightDrag = { id: hit.id, part: hit.part === 'aim' ? 'aim' : 'body', before: s.project };
    if (hit?.type === 'prop' && raw) {
      const obj = propGroup.children.find((c) => c.userData.pick?.id === hit.id)!;
      const pr0 = s.project.props.find((x) => x.id === hit.id)!;
      drag = { id: hit.id, kind: pr0.kind, size: pr0.size ?? sizeOfKind(pr0.kind), obj, offset: [raw[0] - obj.position.x, raw[1] - obj.position.z], moved: false };
    }
  }
}

window.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.moved) {
    const pos: Vec2 = [d.obj.position.x, d.obj.position.z], rot = d.obj.rotation.y, y = d.obj.position.y;
    store.getState().commit((pr) => ({ ...pr, props: pr.props.map((x) => (x.id === d.id ? { ...x, pos, rot, y } : x)) }));
    store.getState().select({ type: 'prop', id: d.id });
  }
});


// ---------- Cast mode ----------
let castAdd: FigureType | null = null;
let castGhost: FigureView | null = null;
let figDrag: { id: string; view: FigureView; offset: Vec2; moved: boolean } | null = null;
const castSnap = (raw: Vec2): Vec2 => {
  const { snapOn, project } = store.getState();
  const st = project.gridStep / 2;
  return snapOn ? [snapToGrid(raw[0], st), snapToGrid(raw[1], st)] : raw;
};

function newFigure(type: FigureType, pos: Vec2): Figure {
  return { id: crypto.randomUUID(), type, pos, rot: 0, height: DEFAULT_HEIGHT[type], build: 1, preset: 'Standing', pose: presetPose('Standing'), model: nextCharacter(type) };
}
/** New figures of a type take turns through that type's people, so two men don't look the same. */
function nextCharacter(type: FigureType): string {
  const pool = CHARACTERS.filter((c) => c.type === type);
  const used = store.getState().project.figures.filter((f) => f.type === type).length;
  return pool[used % pool.length].id;
}
function placeFigure(type: FigureType, pos: Vec2) {
  const f = newFigure(type, pos);
  store.getState().commit((pr) => ({ ...pr, figures: [...pr.figures, f] }));
  setCastAdd(null); // one click, one person
  store.getState().select({ type: 'figure', id: f.id });
}
function setCastAdd(t: FigureType | null) {
  castAdd = t;
  if (castGhost) { scene.remove(castGhost); castGhost = null; }
  if (t) {
    castGhost = new FigureView(newFigure(t, cursor));
    castGhost.traverse((o) => { o.raycast = () => {}; });
    scene.add(castGhost);
  }
  syncUi();
}
function pickFigure(e: PointerEvent): FigureView | null {
  setRay(e);
  const hit = ray.intersectObjects([figGroup], true)[0];
  return (hit?.object.userData.figureRoot as FigureView | undefined) ?? null;
}
function castMove(e: PointerEvent) {
  if (handles.dragging) {
    setRay(e);
    // A prop surface (or the floor) under the cursor, nudged off the surface so the hand rests on it.
    const hits = ray.intersectObjects([propGroup, ground], true);
    const h = hits[0];
    let surface: THREE.Vector3 | null = null;
    if (h) {
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      surface = h.point.clone().addScaledVector(n, 0.04);
    }
    handles.drag(ray, surface);
    updateHighlight();
    return;
  }
  const raw = groundPoint(e);
  if (!raw) return;
  if (figDrag) {
    const p = castSnap([raw[0] - figDrag.offset[0], raw[1] - figDrag.offset[1]]);
    figDrag.view.position.set(p[0], figDrag.view.data.y ?? 0, p[1]);
    figDrag.moved = true;
    return;
  }
  cursor = castSnap(raw);
  if (castGhost) castGhost.position.set(cursor[0], 0, cursor[1]);
}
function castDown(e: PointerEvent) {
  if (e.button !== 0) return;
  const raw = groundPoint(e);
  if (castAdd && raw) { placeFigure(castAdd, castSnap(raw)); return; }
  setRay(e);
  const hk = handles.pick(ray);
  if (hk) { handles.beginDrag(hk, ray, cam); return; }
  const v = pickFigure(e);
  if (v) {
    const hit = ray.intersectObjects([v], true)[0];
    const jk = hit ? v.jointAt(hit) : null;
    if (jk) { sliderJoint = sliderJointFor(jk); inspectorFor = ''; }
  }
  store.getState().select(v ? { type: 'figure', id: v.figureId } : null);
  if (v && raw) figDrag = { id: v.figureId, view: v, offset: [raw[0] - v.position.x, raw[1] - v.position.z], moved: false };
}
window.addEventListener('pointerup', () => {
  if (handles.dragging) {
    const view = handles.attached!;
    const pose = handles.endDrag();
    const f = store.getState().project.figures.find((x) => x.id === view.figureId);
    if (pose && f) updateFigure(f.id, { pose, preset: f.preset.endsWith('(edited)') ? f.preset : `${f.preset} (edited)` });
    return;
  }
  if (!figDrag) return;
  const d = figDrag; figDrag = null;
  if (d.moved) {
    const pos: Vec2 = [d.view.position.x, d.view.position.z];
    updateFigure(d.id, { pos });
  }
});
// Drag from the cast panel buttons onto the floor
canvas.addEventListener('dragover', (e) => {
  e.preventDefault();
  const s = store.getState();
  if (dragKind && s.mode === 'build') { propPlacement = placeAt(e, dragKind, sizeOfKind(dragKind), ghostRot); updateTool(); }
});
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  const kind = e.dataTransfer?.getData('text/previs-prop');
  if (kind && store.getState().mode === 'build') { dropProp(e, kind); showFurniture(false); return; }
  const type = e.dataTransfer?.getData('text/previs-figure') as FigureType;
  if (!type || store.getState().mode !== 'cast') return;
  const raw = groundPoint(e as unknown as PointerEvent);
  if (raw) placeFigure(type, castSnap(raw));
});

/** Turn a person on the spot: about the middle of their body, not the point under their hips. */
function turnFigure(id: string, rot: number) {
  const f = store.getState().project.figures.find((x) => x.id === id), view = figViews.get(id);
  if (f) updateFigure(id, { rot, pos: view ? turnAbout(f.pos, view.middle(), f.rot, rot) : f.pos });
}
function updateFigure(id: string, patch: Partial<Figure>) {
  store.getState().commit((pr) => ({ ...pr, figures: pr.figures.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
  store.getState().select({ type: 'figure', id });
}


// ---------- Light placement, dragging and controls ----------
const KELVIN_DEFAULT = { point: 3200, spot: 3200, directional: 5600 };
const LIGHT_KINDS: [LightKind, string][] = [['point', 'All directions (bulb)'], ['spot', 'Aimed (spot)'], ['directional', 'Sun / window']];
/** Width and softness chosen for the next light to be added (half-angle in degrees; 0 hard .. 1 soft). */
const nextLight = { angle: 32, softness: 0.35 };
const softWord = (n: number) => (n <= 0.15 ? 'hard' : n >= 0.7 ? 'soft' : 'medium');
/** The two sliders that shape a light: how wide its beam is (aimed lights only) and how hard its edges are. */
function shapeSliders(host: HTMLElement, kind: () => LightKind, value: { angle: number; softness: number }, set: (patch: { angle?: number; softness?: number }) => void) {
  const row = (label: string, v: number, min: number, max: number, step: number, fmt: (n: number) => string, on: (n: number) => void) => {
    const lab = el('label', label + ' ');
    const r = el('input', '', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(v) });
    const out = el('span', fmt(v));
    r.addEventListener('input', () => { out.textContent = fmt(Number(r.value)); });
    r.addEventListener('change', () => on(Number(r.value)));
    lab.append(r, out);
    host.append(lab);
    return lab;
  };
  const width = row('Beam width', value.angle * 2, 10, 150, 2, (n) => `${n}°`, (n) => set({ angle: n / 2 }));
  width.hidden = kind() !== 'spot';
  row('Hard ↔ soft', value.softness, 0, 1, 0.05, softWord, (n) => set({ softness: n }));
  return width;
}
function newLight(kind: LightKind, pos: Vec2): SceneLight {
  return {
    id: crypto.randomUUID(), kind, pos, height: kind === 'point' ? 2.4 : kind === 'spot' ? 2.6 : 3, intensity: 1, kelvin: KELVIN_DEFAULT[kind], angle: nextLight.angle, softness: nextLight.softness,
    aim: kind === 'point' ? [pos[0], pos[1]] : kind === 'spot' ? [pos[0] + 0.01, pos[1] + 1.5] : [pos[0] + 2, pos[1] + 2],
  };
}
let lightDrag: { id: string; part: 'body' | 'aim'; before: Project } | null = null;
function moveLight(e: PointerEvent) {
  if (!lightDrag) return;
  const s = store.getState();
  let raw: Vec2 | null;
  if (s.mode === 'camera') raw = topPoint(e);
  else if (lightDrag.part === 'body') {
    // Follow the marker at its own height so it stays under the cursor instead of jumping to the floor point.
    setRay(e);
    const h = s.project.lights.find((l) => l.id === lightDrag!.id)?.height ?? 0;
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), new THREE.Vector3());
    raw = hit ? [hit.x, hit.z] : null;
  } else raw = groundPoint(e);
  if (!raw) return;
  const st = s.project.gridStep / 2;
  const p: Vec2 = s.snapOn ? [snapToGrid(raw[0], st), snapToGrid(raw[1], st)] : raw;
  const part = lightDrag.part, id = lightDrag.id;
  s.preview((pr) => ({ ...pr, lights: pr.lights.map((l) => (l.id === id ? (part === 'aim' ? { ...l, aim: p } : { ...l, pos: p }) : l)) }));
}
window.addEventListener('pointerup', () => {
  if (!lightDrag) return;
  store.getState().commitFrom(lightDrag.before);
  lightDrag = null;
});
const updateLight = (id: string, patch: Partial<SceneLight>) => {
  const keep = store.getState().selection;
  store.getState().commit((pr) => ({ ...pr, lights: pr.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  store.getState().select(keep);
};
/** Controls for one light, used by the Build inspector and the Camera panel. */
function buildLightControls(host: HTMLElement, l: SceneLight) {
  const slider = (label: string, v: number, min: number, max: number, step: number, fmt: (n: number) => string, key: keyof SceneLight) => {
    const lab = el('label', label + ' ');
    const r = el('input', '', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(v) });
    const out = el('span', fmt(v));
    r.addEventListener('input', () => { out.textContent = fmt(Number(r.value)); });
    r.addEventListener('change', () => updateLight(l.id, { [key]: Number(r.value) } as Partial<SceneLight>));
    lab.append(r, out);
    host.append(lab);
  };
  host.append(el('span', { point: 'Light in all directions', spot: 'Aimed light', directional: 'Sun / window' }[l.kind]));
  const kindRow = el('label', 'Direction ');
  const kindSel = el('select');
  for (const [v, t] of LIGHT_KINDS) kindSel.append(el('option', t, { value: v }));
  kindSel.value = l.kind;
  kindSel.addEventListener('change', () => {
    const kind = kindSel.value as LightKind;
    // a bulb has nowhere it points yet: give it somewhere to look when it becomes an aimed one
    const aim: Vec2 = l.kind === 'point' && kind !== 'point' ? aimPoint(l.pos, l.height, 0, 55) : l.aim;
    updateLight(l.id, { kind, aim });
  });
  kindRow.append(kindSel); host.append(kindRow);
  shapeSliders(host, () => l.kind, { angle: l.angle, softness: l.softness ?? 0.35 }, (patch) => updateLight(l.id, patch));
  if (l.kind !== 'point') {
    const at = aimAngles(l.pos, l.height, l.aim);
    const aimRow = (label: string, v: number, min: number, max: number, on: (n: number) => Vec2) => {
      const lab = el('label', label + ' ');
      const r = el('input', '', { type: 'range', min: String(min), max: String(max), step: '1', value: String(Math.round(v)) });
      const out = el('span', `${Math.round(v)}°`);
      r.addEventListener('input', () => { out.textContent = `${r.value}°`; });
      r.addEventListener('change', () => updateLight(l.id, { aim: on(Number(r.value)) }));
      lab.append(r, out); host.append(lab);
    };
    aimRow('Point toward', at.turn, 0, 359, (n) => aimPoint(l.pos, l.height, n, at.tilt));
    aimRow('Tilt down', at.tilt, MIN_TILT, 90, (n) => aimPoint(l.pos, l.height, at.turn, n));
  }
  if (!lookOf().shadows) {
    const b = el('button', 'Turn on shadows to see hard or soft edges');
    b.onclick = () => { const keep = store.getState().selection; store.getState().commit((pr) => ({ ...pr, look: { ...pr.look, shadows: true } })); store.getState().select(keep); inspectorFor = ''; lightHostFor = ''; renderInspector(); };
    host.append(b);
  }
  slider('Brightness', l.intensity, 0, 10, 0.1, (n) => n.toFixed(1), 'intensity');
  slider('Colour', l.kelvin, 2000, 10000, 100, (n) => `${n} K ${n < 4500 ? 'warm' : n > 6500 ? 'cool' : 'neutral'}`, 'kelvin');
  const sw = el('span', '', { className: 'swatch' });
  sw.style.background = `#${lightColor(l.kelvin).multiply(new THREE.Color(l.tint ?? '#ffffff')).getHexString()}`;
  host.append(sw);
  const tintRow = el('div', '', { className: 'tints' });
  tintRow.append(el('span', 'Tint'));
  for (const [name, hex] of [['Red', '#ff5a4d'], ['Orange', '#ff9d3b'], ['Yellow', '#ffe14d'], ['Green', '#5fe08a'], ['Cyan', '#4fd8ff'], ['Blue', '#5c7cff'], ['Magenta', '#ff5ce1']]) {
    const b = el('button', '', { title: `${name} tint`, ariaLabel: `${name} tint`, className: l.tint === hex ? 'chip active' : 'chip' });
    b.style.background = hex;
    b.onclick = () => updateLight(l.id, { tint: hex });
    tintRow.append(b);
  }
  const custom = el('input', '', { type: 'color', title: 'Any colour', ariaLabel: 'Tint colour', value: l.tint ?? '#ffffff' });
  custom.addEventListener('change', () => updateLight(l.id, { tint: custom.value === '#ffffff' ? undefined : custom.value }));
  const none = el('button', 'None', { title: 'No tint' });
  none.onclick = () => updateLight(l.id, { tint: undefined });
  tintRow.append(custom, none);
  host.append(tintRow);
  slider('Height', l.height, 0.3, 8, 0.1, (n) => fmtFt(n), 'height');
  const bounds = sceneBounds();
  for (const [i, label, mid] of [[0, 'X', bounds.cx], [1, 'Z', bounds.cz]] as const) {
    host.append(lengthRow(label, `Light ${label} position`, l.pos[i], Math.min(l.pos[i], mid - bounds.r - 1.5), Math.max(l.pos[i], mid + bounds.r + 1.5), () => {},
      (m) => updateLight(l.id, { pos: i === 0 ? [m, l.pos[1]] : [l.pos[0], m] })));
  }
  const del = el('button', 'Delete light');
  del.onclick = () => { store.getState().commit((pr) => ({ ...pr, lights: pr.lights.filter((x) => x.id !== l.id) })); };
  host.append(del);
}

function stopDrawing() { start = null; updateTool(); }

function deleteSelected() {
  const s = store.getState();
  const sel = s.selection;
  if (!sel) return;
  const what = sel.type === 'prop' ? 'item' : sel.type === 'figure' ? 'person' : sel.type;
  toast(`Deleted the ${what}.`, { action: { label: 'Undo', run: () => store.getState().undo() } });
  s.commit((pr) => {
    if (sel.type === 'light') return { ...pr, lights: pr.lights.filter((x) => x.id !== sel.id) };
    if (sel.type === 'figure') return { ...pr, figures: pr.figures.filter((x) => x.id !== sel.id) };
    if (sel.type === 'prop') return { ...pr, props: pr.props.filter((x) => x.id !== sel.id) };
    if (sel.type === 'opening') return { ...pr, openings: pr.openings.filter((x) => x.id !== sel.id) };
    return { ...pr, walls: pr.walls.filter((x) => x.id !== sel.id), openings: pr.openings.filter((x) => x.wallId !== sel.id) };
  });
}

// ---------- Toolbar UI ----------
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('#modes button')];
function setMode(m: Mode) { stopDrawing(); setCastAdd(null); store.getState().select(null); store.getState().setMode(m); }
modeButtons.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as Mode)));

const tools = document.getElementById('tools')!;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const el = (tag: string, text = '', props: Record<string, unknown> = {}): any => Object.assign(document.createElement(tag), { textContent: text }, props);
/** The ✕ in the corner of a floating panel. */
const closeButton = (run: () => void) => {
  const b = el('button', '✕', { className: 'close', title: 'Close (Esc)' });
  b.setAttribute('aria-label', 'Close');
  b.addEventListener('click', run);
  return b;
};
/** Mark a control as advanced-only: hidden in Simple mode. */
const adv = <T extends Element>(x: T): T => { x.classList.add('adv'); return x; };

// Simple / Advanced interface mode (remembered between sessions; Simple for first-time use)
type UiMode = 'simple' | 'advanced';
const UI_KEY = 'previs.ui';
function setUiMode(m: UiMode) {
  document.body.dataset.ui = m;
  try { localStorage.setItem(UI_KEY, m); } catch { /* private mode */ }
  document.querySelectorAll<HTMLButtonElement>('#ui-mode button').forEach((b) => b.classList.toggle('active', b.dataset.ui === m));
  if (m === 'simple') { // never leave the user on a tool that is hidden
    const st = store.getState();
    if (st.tool === 'light') st.setTool('select');
  }
}
document.querySelectorAll<HTMLButtonElement>('#ui-mode button').forEach((b) => b.addEventListener('click', () => setUiMode(b.dataset.ui as UiMode)));
setUiMode((localStorage.getItem(UI_KEY) as UiMode | null) === 'advanced' ? 'advanced' : 'simple');

const toolBtns = new Map<Tool, HTMLButtonElement>();
for (const [t, label, icon, key] of [['select', 'Select', 'select', 'V'], ['wall', 'Walls', 'wall', 'W'], ['door', 'Door', 'door', 'D'], ['window', 'Window', 'window', 'N'], ['prop', 'Models', 'cube', 'P'], ['light', 'Light', 'light', 'L']] as [Tool, string, IconName, string][]) {
  const b = el('button', label, { title: `${label} (${key})` });
  iconButton(b, icon);
  b.addEventListener('click', () => { start = null; store.getState().setTool(t); });
  toolBtns.set(t, b);
  if (t === 'light' || t === 'prop') adv(b); // Furniture covers placing for everyday use
  tools.append(b);
}
const propSel = el('select');
propSel.addEventListener('change', () => store.getState().setTool('prop', propSel.value));
let lightKind: LightKind = 'point';
const lightSel = el('select');
for (const [v, t] of LIGHT_KINDS) lightSel.append(el('option', t, { value: v }));
const lightShape = el('div', '', { id: 'light-shape' });
const widthRow = shapeSliders(lightShape, () => lightKind, nextLight, (patch) => Object.assign(nextLight, patch));
lightSel.addEventListener('change', () => { lightKind = lightSel.value as LightKind; widthRow.hidden = lightKind !== 'spot'; });
const importBtn = el('button', 'Import model', { title: 'Import your own 3D model (GLB)' });
iconButton(importBtn, 'import');
importBtn.addEventListener('click', () => pickFile('.glb,.gltf', async (f) => {
  try {
    const dataUrl = await readDataUrl(f);
    const id = crypto.randomUUID();
    store.getState().commit((pr) => ({ ...pr, models: [...pr.models, { id, name: f.name.replace(/\.[^.]+$/, ''), dataUrl }] }));
    store.getState().setTool('prop', `model:${id}`);
  } catch { toast(`Could not read ${f.name}. Check that it has finished downloading to this computer.`, { error: true }); }
}));
adv(importBtn);
tools.append(importBtn);
/** The right-hand panel: what is selected first, then options for the current stage. */
const side = document.getElementById('side')!;
const card = (title: string, id: string) => {
  const c = el('section', '', { id, className: 'card' });
  c.append(el('h3', title));
  side.append(c);
  return c as HTMLElement;
};
const toolCard = card('Tool options', 'tool-card');
propSel.setAttribute('aria-label', 'Model to place'); lightSel.setAttribute('aria-label', 'Light direction');
const openingSize = el('div', '', { id: 'opening-size' });
toolCard.append(propSel, lightSel, lightShape, openingSize);
let openingSizeFor = '';
function syncOpeningSize(tool: string) {
  const kind = tool === 'door' || tool === 'window' ? tool : '';
  openingSize.style.display = kind ? '' : 'none';
  if (kind === openingSizeFor) return;
  openingSizeFor = kind;
  if (!kind) return;
  const d = nextOpening[kind];
  const row = (label: string, title: string, key: 'width' | 'height' | 'sill', min: number, max: number) =>
    lengthRow(label, title, d[key], min, max, (m) => { d[key] = m; }, (m) => { d[key] = Math.max(m, key === 'sill' ? 0 : 0.3); openingSizeFor = ''; syncOpeningSize(kind); });
  openingSize.replaceChildren(
    el('small', `Size of the next ${kind}. Click one that is already in a wall to change it.`),
    row('W', 'Width of the next one', 'width', 0.3, 3.7), row('H', 'Height of the next one', 'height', 0.3, 3),
    ...(kind === 'window' ? [row('Sill', 'Bottom edge of the next one above the floor', 'sill', 0, 2)] : []));
}

// ---------- More people: download any other Rocketbox character into this browser ----------
const installed = new Set<string>();
installedIds().then((ids) => { ids.forEach((i) => installed.add(i)); inspectorFor = ''; }).catch(() => {});
const busy = new Map<string, number>(); // id → progress 0–1
const peopleBtn = el('button', 'More people…');
const peoplePanel = el('div', '', { id: 'people-panel' });
peoplePanel.style.display = 'none';
document.body.append(peoplePanel);
let peopleGroup = 'Adults';
const reloadPerson = (id: string) => { forgetCharacter(id); for (const v of figViews.values()) if (v.data.model === id) v.reload(); inspectorFor = ''; renderInspector(); };
function peopleAction(id: string): HTMLButtonElement {
  const person = PEOPLE.find((p) => p.id === id)!;
  const shipped = CHARACTERS.some((c) => c.id === id);
  const b = el('button', '') as HTMLButtonElement;
  b.dataset.id = id;
  if (shipped) { b.textContent = 'Included'; b.disabled = true; }
  else if (busy.has(id)) { b.textContent = `${Math.round(busy.get(id)! * 100)}%`; b.disabled = true; }
  else if (installed.has(id)) {
    b.textContent = 'Remove';
    b.onclick = async () => {
      if (!confirm(`Remove ${person.label}? Figures using them will be shown as someone else until you download them again.`)) return;
      await removePerson(id); installed.delete(id); reloadPerson(id); b.replaceWith(peopleAction(id));
    };
  } else {
    b.textContent = `Download · ${person.mb} MB`;
    b.onclick = async () => {
      const update = () => peoplePanel.querySelector(`button[data-id="${id}"]`)?.replaceWith(peopleAction(id));
      busy.set(id, 0); update();
      try {
        await downloadPerson(person, (f) => { busy.set(id, f); update(); });
        installed.add(id); reloadPerson(id);
        toast(`${person.label} added. Pick them in a figure's list of people.`);
      } catch (err) {
        toast(`Could not download ${person.label}: ${err instanceof Error ? err.message : err}`, { error: true });
      }
      busy.delete(id); update();
    };
  }
  return b;
}
function drawPeople() {
  const head = el('div', '', { className: 'sec' });
  head.append(el('span', 'More people'), el('small', 'From Microsoft Rocketbox (free, MIT licence). Downloads come from Microsoft\u2019s GitHub and are kept in this browser; each is shrunk to about 1 MB after download.'));
  const tabs = el('div', '', { className: 'tabs' });
  for (const g of ['Adults', 'Children', 'Professions']) {
    const t = el('button', g); t.classList.toggle('active', g === peopleGroup);
    t.onclick = () => { peopleGroup = g; drawPeople(); };
    tabs.append(t);
  }
  const grid = el('div', '', { className: 'grid' });
  for (const p of PEOPLE.filter((x) => x.group === peopleGroup)) {
    const card = el('div', '', { className: 'person' });
    card.append(el('img', '', { src: p.preview, alt: navigator.onLine ? '' : 'No picture offline', loading: 'lazy' }), el('span', p.label), peopleAction(p.id));
    grid.append(card);
  }
  head.prepend(closeButton(() => showPeople(false)));
  peoplePanel.replaceChildren(head, tabs, grid);
}
const showPeople = (on: boolean) => {
  if (on) drawPeople();
  peoplePanel.style.display = on ? '' : 'none';
  peopleBtn.classList.toggle('active', on);
};
peopleBtn.addEventListener('click', () => showPeople(peoplePanel.style.display === 'none'));

// ---------- Furniture library ----------
/** Follow a finger from a catalog card into the room. A swipe along the list is left to the browser to scroll. */
function pullOut(down: PointerEvent, kind: string) {
  let pulling = false;
  const at = (e: PointerEvent) => ({ clientX: e.clientX, clientY: e.clientY - 36 }); // above the finger, where it can be seen
  const inRoom = (p: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    return p.clientX >= r.left && p.clientX <= r.right && p.clientY >= r.top && p.clientY <= r.bottom;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    if (!pulling) {
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 12) return;
      pulling = true;
      dragKind = kind;
      store.getState().setTool('prop', kind);
      furnPanel.classList.add('pulling');
    }
    if (inRoom(at(e))) { propPlacement = placeAt(at(e), kind, sizeOfKind(kind), ghostRot); updateTool(); }
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!pulling) return;
    furnPanel.classList.remove('pulling');
    dragKind = '';
    if (e.type === 'pointerup' && inRoom(at(e))) { dropProp(at(e), kind); showFurniture(false); } else store.getState().setTool('select');
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
const dropProp = (e: { clientX: number; clientY: number }, kind: string) => {
  const pl = placeAt(e, kind, sizeOfKind(kind), 0);
  dragKind = '';
  if (!pl) { store.getState().setTool('select'); toast('Wall pieces need a wall under the cursor: drop onto a wall.'); return; }
  const id = crypto.randomUUID();
  const prop = { id, kind, pos: pl.pos, rot: pl.rot, ...(pl.y ? { y: pl.y } : {}) };
  store.getState().commit((pr) => ({ ...pr, props: [...pr.props, prop] }));
  store.getState().setTool('select');
  store.getState().select({ type: 'prop', id });
};
const thumbs = new Map<string, string>();
let thumbR: THREE.WebGLRenderer | null = null;
let thumbQueue: Promise<unknown> = Promise.resolve();
/** Render a small picture of a catalog piece, one at a time, and hand it to `img` when ready. */
function thumbInto(key: string, img: HTMLImageElement) {
  const have = thumbs.get(key);
  if (have) { img.src = have; return; }
  thumbQueue = thumbQueue.then(async () => {
    try {
      const m = await loadFurniture(key);
      thumbR ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbR.setSize(96, 72); thumbR.setClearColor(0x000000, 0);
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xffffff, 0x666a72, 1.8));
      const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(2, 4, 3); sc.add(dl);
      const o = m.clone(true); sc.add(o);
      const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
      const r = Math.max(sz.x, sz.y, sz.z) * 1.15;
      const pc = new THREE.PerspectiveCamera(30, 96 / 72, 0.05, 100);
      pc.position.set(c.x + r * 1.5, c.y + r * 1.1, c.z + r * 2.3); pc.lookAt(c);
      thumbR.render(sc, pc);
      const url = thumbR.domElement.toDataURL('image/png');
      thumbs.set(key, url);
      img.src = url;
    } catch { /* leave the card without a picture */ }
  });
}
const furnBtn = el('button', 'Furniture');
const furnPanel = el('div', '', { id: 'furniture-panel' });
furnPanel.style.display = 'none';
document.body.append(furnPanel);
let furnBuilt = false;
function buildFurniturePanel() {
  furnBuilt = true;
  const head = el('div', '', { className: 'sec' });
  head.append(el('span', 'Furniture'), el('small', document.body.classList.contains('touch') ? 'Drag a piece into the room, or tap it and then tap the floor. It sits against walls or the ceiling by itself.' : 'Drag a piece into the room, or click it and then click the floor. It sits against walls or the ceiling by itself.'));
  furnPanel.append(head);
  head.prepend(closeButton(() => furnBtn.click()));
  const search = el('input', '', { type: 'search', id: 'furniture-search', placeholder: 'Search furniture', ariaLabel: 'Search furniture' });
  const none = el('p', 'Nothing matches. Try a shorter word.', { className: 'none', hidden: true });
  furnPanel.append(search, none);
  search.addEventListener('input', () => {
    let found = 0;
    for (const sec of (furnPanel as HTMLElement).querySelectorAll<HTMLElement>('.cat')) {
      let shown = 0;
      for (const card of sec.querySelectorAll<HTMLElement>('.grid button')) {
        card.hidden = !matches(search.value, card.dataset.words!);
        if (!card.hidden) shown++;
      }
      sec.hidden = !shown;
      found += shown;
    }
    none.hidden = found > 0;
  });
  const cats: Category[] = ['Living', 'Bedroom', 'Kitchen', 'Bathroom', 'Office', 'Decor & small', 'Wall & ceiling'];
  for (const cat of cats) {
    const items = CATALOG.filter((c) => c.category === cat);
    if (!items.length) continue;
    const sec = el('div', '', { className: 'cat' });
    sec.append(el('h4', cat));
    const grid = el('div', '', { className: 'grid' });
    for (const c of items) {
      const n = naturalSize(c.key);
      const card = el('button', '', { draggable: true, title: `${c.label} · ${n.map(fmtFt).join(' × ')}` });
      card.dataset.key = c.key;
      card.dataset.words = `${c.label} ${cat} ${c.mount}`;
      const img = el('img', '', { alt: '' }); thumbInto(c.key, img);
      card.append(img, el('span', c.label), el('small', c.mount === 'wall' ? 'wall' : c.mount === 'ceiling' ? 'ceiling' : 'floor'));
      card.addEventListener('click', () => {
        store.getState().setTool('prop', c.key);
        if (document.body.classList.contains('touch')) showFurniture(false); // get the list off the floor
      });
      card.addEventListener('pointerdown', (e: PointerEvent) => {
        card.draggable = e.pointerType !== 'touch';
        if (e.pointerType === 'touch') pullOut(e, c.key);
      });
      card.addEventListener('dragstart', (e: DragEvent) => {
        e.dataTransfer?.setData('text/previs-prop', c.key);
        dragKind = c.key;
        store.getState().setTool('prop', c.key);
        setTimeout(() => furnPanel.classList.add('pulling')); // out of the way, once the browser has its drag picture
      });
      card.addEventListener('dragend', () => { dragKind = ''; furnPanel.classList.remove('pulling'); });
      grid.append(card);
    }
    sec.append(grid);
    furnPanel.append(sec);
  }
}
function showFurniture(on: boolean) {
  if (on && !furnBuilt) buildFurniturePanel();
  // Select, so that the click that closes the menu draws nothing. Not if already there: that would drop the selection.
  if (on && store.getState().tool !== 'select') store.getState().setTool('select');
  furnPanel.style.display = on ? '' : 'none';
  furnBtn.classList.toggle('active', on);
}
furnBtn.addEventListener('click', () => showFurniture(furnPanel.style.display === 'none'));
iconButton(furnBtn, 'furniture');
furnBtn.title = 'Furniture and fixtures to drag into the room';
tools.insertBefore(furnBtn, importBtn);
// A press anywhere else puts the catalog away (and still does whatever it was for).
window.addEventListener('pointerdown', (e) => {
  const t = e.target as Node;
  if (furnPanel.style.display !== 'none' && !furnPanel.contains(t) && !furnBtn.contains(t)) showFurniture(false);
}, true);

// Room generator + wall height, in metres
const numField = (label: string, value: number, step = 0.1, min = 0.1) => {
  const lab = el('label', label + ' ');
  const inp = el('input', '', { type: 'number', value: String(value), step: String(step), min: String(min) });
  lab.append(inp);
  return { lab, inp };
};
const rw = numField('W ft', 16, 0.5, 2), rd = numField('D ft', 13, 0.5, 2), rh = numField('Wall H ft', 9, 0.5, 2);
withSlider(rw.inp, 2, 60, 0.5); withSlider(rd.inp, 2, 60, 0.5); withSlider(rh.inp, 2, 20, 0.5);
const roomBtn = el('button', 'Add room');
roomBtn.addEventListener('click', () => {
  const w = fromFt(Math.max(2, Number(rw.inp.value) || 16)), d = fromFt(Math.max(2, Number(rd.inp.value) || 13));
  store.getState().commit((pr) => {
    const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
    const c: Vec2[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const walls: Wall[] = c.map((a, i) => ({ id: crypto.randomUUID(), a, b: c[(i + 1) % 4], height: pr.wallHeight, thickness: fromFt(0.5) }));
    const first = !pr.walls.length && !pr.shots.length;
    const camera = first ? { ...pr.camera, pos: [0, z1 - 0.3] as Vec2, pan: 0 } : pr.camera;
    return { ...pr, walls: [...pr.walls, ...walls], camera };
  });
});
rh.inp.addEventListener('change', () => {
  const h = fromFt(Math.max(2, Number(rh.inp.value) || 9));
  store.getState().commit((pr) => ({ ...pr, wallHeight: h, walls: pr.walls.map((w) => ({ ...w, height: h })) }));
});
adv(rh.lab);
const roomCard = card('Add a room', 'room-card');
rw.lab.firstChild!.textContent = 'Width (ft) '; rd.lab.firstChild!.textContent = 'Depth (ft) '; rh.lab.firstChild!.textContent = 'Wall height (ft) ';
roomBtn.classList.add('primary');
const prefabBtn = el('button', 'Ready-made rooms…', { title: 'Furnished rooms with doors and windows' });
prefabBtn.addEventListener('click', () => showPrefabs());
roomCard.append(rw.lab, rd.lab, rh.lab, roomBtn, prefabBtn);

const snapBtn = el('button');
snapBtn.addEventListener('click', () => store.getState().toggleSnap());
const cutBtn = el('button');
cutBtn.addEventListener('click', () => store.getState().toggleCutaway());
adv(snapBtn);
const viewCard = card('Viewing', 'view-card');
snapBtn.textContent = 'Snap to grid'; snapBtn.title = 'Snap to grid (G)';
cutBtn.textContent = 'Fade near walls'; cutBtn.title = 'See through the walls between you and the room (C)';
viewCard.append(snapBtn, cutBtn);

// Cast toolbar
const castTools = el('div');
castTools.id = 'cast-tools';
for (const [t, label, icon] of [['male', 'Man', 'man'], ['female', 'Woman', 'woman'], ['child', 'Child', 'child']] as [FigureType, string, IconName][]) {
  const b = el('button', label, { draggable: true, title: `Add a ${label.toLowerCase()}: click, then click the floor (or drag onto it)` });
  iconButton(b, icon);
  b.dataset.fig = t;
  b.addEventListener('click', () => setCastAdd(castAdd === t ? null : t));
  b.addEventListener('dragstart', (e: DragEvent) => e.dataTransfer?.setData('text/previs-figure', t));
  castTools.append(b);
}
castTools.append(peopleBtn);
document.getElementById('tools')!.after(castTools);
iconButton(peopleBtn, 'people', 'More people');
const castCard = card('Cast', 'cast-card');
castCard.append(el('p', 'Choose Man, Woman or Child on the left, then click the floor. Click a person to change who they are, their pose and size.'),
  el('p', 'Drag the coloured dots to move hands, feet, head or hips.'));

document.getElementById('undo')!.addEventListener('click', () => store.getState().undo());
document.getElementById('redo')!.addEventListener('click', () => store.getState().redo());
document.getElementById('save')!.addEventListener('click', () => {
  const a = el('a', '', { href: URL.createObjectURL(new Blob([JSON.stringify(store.getState().project, null, 2)], { type: 'application/json' })), download: 'hillboards-project.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
});
document.getElementById('load')!.addEventListener('click', () => pickFile('application/json', async (f) => {
  try {
    const json: unknown = JSON.parse(await f.text());
    if (isBackup(json)) {
      if (confirm('This is a full backup. Restore it? Rooms and downloaded people are added, and the open project is replaced (it is saved to Rooms first).')) await restoreFrom(json);
      return;
    }
    store.getState().load(checkProject(json));
  } catch { toast('That is not a HillBoards project or backup file.', { error: true }); }
}));


for (const [id, icon] of [['undo', 'undo'], ['redo', 'redo'], ['new-room', 'newRoom'], ['rooms-menu', 'rooms'], ['save', 'save'], ['load', 'open'], ['help', 'help']] as [string, IconName][]) iconButton(document.getElementById(id)!, icon);
// Tell screen readers which toggle buttons are on; the "active" class is what shows it on screen.
const pressed = (b: Element) => { if (b instanceof HTMLButtonElement) b.setAttribute('aria-pressed', String(b.classList.contains('active'))); };
new MutationObserver((list) => list.forEach((m) => pressed(m.target as Element))).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
document.querySelectorAll('button.active').forEach(pressed);

// ---------- Empty set: say what to do first ----------
const emptyCard = el('div', '', { id: 'empty-state' });
const startBtn = (label: string, primary: boolean, run: () => void) => { const b = el('button', label, { className: primary ? 'primary' : '' }); b.onclick = run; return b; };
emptyCard.append(el('h2', 'Start your set'), el('p', 'Make a room to size, or draw the walls yourself.'),
  startBtn('Choose a ready-made room', true, () => showPrefabs()),
  startBtn('Add a 16 × 13 ft room', false, () => roomBtn.click()),
  startBtn('Draw walls', false, () => { store.getState().setTool('wall'); emptyCard.style.display = 'none'; toast('Click the floor to start a wall, click again to finish it.'); }),
  startBtn('Open a file', false, () => document.getElementById('load')!.click()));
document.body.append(emptyCard);

// ---------- Navigation: drag empty space to orbit from any angle ----------
/** What a press lands on. A fingertip is blunt, so a touch that just misses an item still takes it. */
function pickUnder(e: PointerEvent) {
  const hit = pickObject(e);
  const item = (h: typeof hit) => h?.type === 'prop' || h?.type === 'light';
  if (e.pointerType !== 'touch' || item(hit)) return hit;
  for (const [dx, dy] of [[0, -16], [16, 0], [0, 16], [-16, 0]]) {
    const near = pickObject({ clientX: e.clientX + dx, clientY: e.clientY + dy } as PointerEvent);
    if (item(near)) return near;
  }
  return hit;
}
/** Is a finger or button holding something that moves? The camera must stay still while it is. */
const holding = () => !!(drag || figDrag || lightDrag || handles.dragging);
/** Should a left-button press start an orbit? Yes on empty space, never when it would grab something. */
function leftOrbits(e: PointerEvent): boolean {
  if (e.shiftKey || e.altKey) return true; // shift-drag pans, alt-drag orbits, with any tool
  const s = store.getState();
  if (e.pointerType === 'touch' && placing()) return true;
  if (s.mode === 'build') {
    if (s.tool !== 'select') return false;
    const hit = pickUnder(e);
    return !hit || (hit.type !== 'prop' && hit.type !== 'light');
  }
  if (s.mode === 'cast') {
    if (castAdd) return false;
    setRay(e);
    return !handles.pick(ray) && !pickFigure(e);
  }
  return false;
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// On window, capture phase: ahead of OrbitControls in every browser, whatever order it runs the canvas's listeners in.
window.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas || e.button !== 0) return;
  const st = store.getState();
  // Touching a piece of furniture while still holding the furniture tool means "move this", not "add another".
  if (e.pointerType === 'touch' && st.mode === 'build' && st.tool === 'prop' && pickUnder(e)?.type === 'prop') st.setTool('select');
  const orbit = leftOrbits(e);
  controls.mouseButtons.LEFT = orbit ? THREE.MOUSE.ROTATE : (-1 as THREE.MOUSE);
  controls.touches.ONE = orbit ? THREE.TOUCH.ROTATE : (-1 as THREE.TOUCH); // so a finger can drag things
}, true);
// Let the camera move again once whatever was held is let go (after the handlers that finish the drag).
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => queueMicrotask(() => setTimeout(() => { controls.enabled = store.getState().mode !== 'camera'; })));

function sceneExtent() {
  const b = sceneBounds();
  return { cx: b.cx, cz: b.cz, r: b.r };
}
/** Frame the whole scene from a standard direction. */
function viewPreset(name: 'fit' | 'top' | 'front' | 'side' | 'iso') {
  const { cx, cz, r } = sceneExtent();
  const d = Math.max(6, r * 2.6);
  const dirs = { fit: [0.55, 0.62, 0.8], iso: [0.7, 0.62, 0.7], top: [0, 1, 0.001], front: [0, 0.18, 1], side: [1, 0.18, 0] } as const;
  const v = dirs[name];
  controls.target.set(cx, name === 'top' ? 0 : 1, cz);
  const dist = name === 'top' ? d * 1.5 : d; // straight down needs more height to fit the same area
  cam.position.set(cx + v[0] * dist, controls.target.y + v[1] * dist, cz + v[2] * dist);
  controls.update();
}
const viewBar = el('div'); viewBar.id = 'view-btns';
for (const [k, label, tip] of [['fit', 'Fit', 'Frame everything'], ['top', 'Top', 'Straight down'], ['front', 'Front', 'Look from the front'], ['side', 'Side', 'Look from the side'], ['iso', 'Iso', 'Corner view']] as const) {
  const b = el('button', label, { title: tip });
  b.addEventListener('click', () => viewPreset(k));
  viewBar.append(b);
}
document.getElementById('actions')!.before(viewBar);

// A small live picture of what the camera sees, in the corner of Build and Cast. Desktop only: a phone has no room.
const PIP_KEY = 'previs.pip';
let pipOn = false;
try { pipOn = localStorage.getItem(PIP_KEY) === '1'; } catch { /* private mode */ }
const pipBtn = el('button', 'Camera preview', { id: 'pip-toggle', title: 'Show what the camera sees in the corner of the view' });
const pipBox = el('button', '', { id: 'pip', title: 'Open Camera mode', ariaLabel: 'Camera preview. Open Camera mode' });
const showPipState = () => { pipBtn.classList.toggle('active', pipOn); pipBtn.setAttribute('aria-pressed', String(pipOn)); };
pipBtn.addEventListener('click', () => {
  pipOn = !pipOn;
  try { localStorage.setItem(PIP_KEY, pipOn ? '1' : '0'); } catch { /* ignore */ }
  showPipState();
});
pipBox.addEventListener('click', () => setMode('camera'));
showPipState();
viewBar.append(pipBtn);
document.body.append(pipBox);


// ---------- Room library: New room auto-saves the current one ----------
const ROOM_KEY = 'previs.currentRoom';
let currentRoomId: string | null = localStorage.getItem(ROOM_KEY);
const setCurrentRoom = (id: string | null) => {
  currentRoomId = id;
  try { if (id) localStorage.setItem(ROOM_KEY, id); else localStorage.removeItem(ROOM_KEY); } catch { /* ignore */ }
};
/** Small picture of whatever the canvas is showing right now. */
async function thumbnail(): Promise<string> {
  await new Promise((r) => requestAnimationFrame(r)); // after this frame's render, while the buffer still holds it
  try {
    const c = document.createElement('canvas'); c.width = 160; c.height = 90;
    const x = c.getContext('2d')!;
    const sw = canvas.width, sh = canvas.height, ar = 16 / 9;
    const w = Math.min(sw, sh * ar), h = w / ar;
    x.drawImage(canvas, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, 160, 90);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return ''; }
}
/** Save the open room to the library (keeps its name if it was saved before). Returns its name, or null if empty. */
async function saveCurrentRoom(): Promise<string | null> {
  const project = store.getState().project;
  if (isEmptyProject(project)) return null;
  const id = currentRoomId ?? crypto.randomUUID();
  const prev = await getRoom(id).catch(() => undefined);
  const name = prev?.name ?? uniqueName(roomName(new Date()), (await listRooms().catch(() => [])).map((r) => r.name));
  await saveRoom({ id, name, savedAt: Date.now(), thumb: await thumbnail(), project });
  setCurrentRoom(id);
  return name;
}
const say = (t: string) => toast(t);

// ---------- Ready-made rooms ----------
/** A small drawing of a prefab seen from above, back wall at the top. */
function planOf(p: Prefab): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `-0.6 -0.6 ${p.w + 1.2} ${p.d + 1.2}`);
  svg.setAttribute('aria-hidden', 'true');
  const rect = (x: number, z: number, w: number, d: number, cls: string) => {
    const r = document.createElementNS(ns, 'rect');
    for (const [k, v] of [['x', x], ['y', z], ['width', w], ['height', d]] as const) r.setAttribute(k, String(v));
    r.setAttribute('class', cls); svg.append(r);
  };
  rect(-0.25, -0.25, p.w + 0.5, p.d + 0.5, 'shell');
  const pieces = placePieces(p).filter((q) => q.k !== 'ceilingFan' && q.k !== 'lampSquareCeiling').sort((a, b) => Number(b.k.startsWith('rug')) - Number(a.k.startsWith('rug')) || a.y - b.y);
  for (const q of pieces) {
    const turned = Math.abs(Math.sin(q.rot)) > 0.5, w = turned ? q.d : q.w, d = turned ? q.w : q.d;
    rect(q.x - w / 2, q.z - d / 2, w, d, q.k.startsWith('rug') ? 'rug' : 'piece');
  }
  for (const g of p.gaps) {
    const width = g.width ?? (g.kind === 'door' ? 3 : 4), flat = g.on === 'N' || g.on === 'S', edge = g.on === 'N' || g.on === 'W' ? -0.5 : (flat ? p.d : p.w);
    if (flat) rect(g.at - width / 2, edge, width, 0.5, g.kind); else rect(edge, g.at - width / 2, 0.5, width, g.kind);
  }
  return svg;
}
let prefabDialog: HTMLDialogElement | null = null;
function showPrefabs() {
  if (!prefabDialog) {
    const dialog = el('dialog', '', { id: 'prefabs' });
    const head = el('div', '', { className: 'head' });
    head.append(el('h2', 'Ready-made rooms'), closeButton(() => dialog.close()));
    dialog.append(head, el('p', 'Furnished, with doors and windows. The room you have open is saved to Rooms first, and everything in the new one can be moved or changed.'));
    for (const type of PREFAB_TYPES) {
      dialog.append(el('h3', type));
      const grid = el('div', '', { className: 'grid' });
      for (const p of PREFABS.filter((x) => x.type === type)) {
        const card = el('button', '', { className: 'prefab' });
        card.dataset.id = p.id;
        card.append(planOf(p), el('span', p.name), el('small', `${p.w} × ${p.d} ft`));
        card.onclick = () => { dialog.close(); void openPrefab(p); };
        grid.append(card);
      }
      dialog.append(grid);
    }
    document.body.append(dialog);
    prefabDialog = dialog;
  }
  prefabDialog!.showModal();
  prefabDialog!.scrollTop = 0;
}
async function openPrefab(p: Prefab) {
  try {
    const name = await saveCurrentRoom();
    stopDrawing(); setCastAdd(null);
    const room = buildPrefab(p, () => crypto.randomUUID()), blank = emptyProject();
    store.getState().load({ ...blank, walls: room.walls, openings: room.openings, props: room.props, wallHeight: room.wallHeight, camera: { ...blank.camera, pos: room.camera, pan: 0 } });
    setCurrentRoom(null);
    store.getState().setMode('build'); store.getState().setTool('select');
    viewPreset('fit');
    say(name ? `Saved “${name}” to Rooms. Opened ${p.name}.` : `Opened ${p.name}.`);
  } catch (err) {
    toast('Could not save the current room, so it was left open: ' + (err instanceof Error ? err.message : err), { error: true });
  }
}
async function newRoom() {
  try {
    const name = await saveCurrentRoom();
    stopDrawing(); setCastAdd(null);
    store.getState().load(emptyProject());
    setCurrentRoom(null);
    store.getState().setMode('build'); store.getState().setTool('select');
    viewPreset('fit');
    say(name ? `Saved “${name}” to Rooms. New blank room ready.` : 'New blank room ready.');
  } catch (err) {
    toast('Could not save the current room, so it was left open: ' + (err instanceof Error ? err.message : err), { error: true });
  }
}
async function openRoom(id: string) {
  if (id === currentRoomId) return;
  try {
    const room = await getRoom(id);
    if (!room) return;
    const name = await saveCurrentRoom();
    stopDrawing(); setCastAdd(null);
    store.getState().load(room.project);
    setCurrentRoom(id);
    viewPreset('fit');
    say(`Opened “${room.name}”` + (name ? ` · saved “${name}”` : ''));
  } catch (err) {
    toast('Could not open that room: ' + (err instanceof Error ? err.message : err), { error: true });
  }
}
const roomsPanel = el('div'); roomsPanel.id = 'rooms-panel'; roomsPanel.style.display = 'none';
document.body.append(roomsPanel);
async function drawRooms() {
  roomsPanel.replaceChildren(el('div', 'Loading…'));
  let rooms: SavedRoom[] = [];
  try { rooms = await listRooms(); } catch { roomsPanel.replaceChildren(el('div', 'Saved rooms are unavailable in this browser.')); return; }
  roomsPanel.replaceChildren();
  const title = el('div', 'Saved rooms', { className: 'sec' });
  title.prepend(closeButton(() => { roomsPanel.style.display = 'none'; }));
  roomsPanel.append(title);
  if (!rooms.length) roomsPanel.append(el('div', 'None yet. “New room” saves the one you are working on here.', { className: 'empty' }));
  for (const r of rooms) {
    const row = el('div', '', { className: 'room-row' + (r.id === currentRoomId ? ' current' : '') });
    const img = el('img', '', { src: r.thumb || '', alt: '' });
    const info = el('div');
    const nm = el('b', r.name + (r.id === currentRoomId ? ' (open)' : ''));
    const meta = el('small', `${r.project.walls.length} walls · ${r.project.figures.length} figures · ${new Date(r.savedAt).toLocaleString()}`);
    info.append(nm, meta);
    const open = el('button', 'Open'); open.disabled = r.id === currentRoomId;
    open.onclick = async () => { roomsPanel.style.display = 'none'; await openRoom(r.id); };
    const ren = el('button', 'Rename');
    ren.onclick = async () => {
      const n = prompt('Room name?', r.name)?.trim();
      if (n) { await saveRoom({ ...r, name: n }); drawRooms(); }
    };
    const del = el('button', 'Delete');
    del.onclick = async () => {
      if (!confirm(`Delete “${r.name}”? This cannot be undone.`)) return;
      await deleteRoom(r.id);
      if (r.id === currentRoomId) setCurrentRoom(null);
      drawRooms();
    };
    row.append(img, info, open, ren, del);
    roomsPanel.append(row);
  }
}
document.getElementById('new-room')!.addEventListener('click', () => { roomsPanel.style.display = 'none'; void newRoom(); });
document.getElementById('rooms-menu')!.addEventListener('click', () => {
  const show = roomsPanel.style.display === 'none';
  roomsPanel.style.display = show ? '' : 'none';
  if (show) void drawRooms();
});
document.addEventListener('pointerdown', (e) => {
  if (roomsPanel.style.display !== 'none' && !roomsPanel.contains(e.target as Node) && !(e.target as Element).closest('#rooms-menu')) roomsPanel.style.display = 'none';
}, true);
// Keep the open room's saved copy fresh while you work, so closing the tab never loses it either.
let roomSaveTimer: number | undefined;
store.subscribe((s, prev) => {
  if (s.project === prev.project || !currentRoomId) return;
  window.clearTimeout(roomSaveTimer);
  roomSaveTimer = window.setTimeout(() => { void saveCurrentRoom().catch(() => {}); }, 4000);
});

// ---------- Inspector (selected item, real dimensions) ----------
const inspector = document.getElementById('inspector')!;
let inspectorFor = '';
function renderInspector() {
  const s = store.getState();
  const sel = s.selection;
  const key = sel ? `${sel.type}:${sel.id}:${s.project.walls.length}:${s.project.customPoses.length}` : '';
  if (!sel || (sel.type === 'figure') !== (s.mode === 'cast') || s.mode === 'camera') { inspector.style.display = 'none'; inspectorFor = ''; return; }
  inspector.style.display = 'flex';
  const sig = key + (sel.type === 'opening' ? JSON.stringify(s.project.openings.find((x) => x.id === sel.id)) : '') + ':' + s.project.lights.length + ':' + (sel.type === 'light' ? JSON.stringify(s.project.lights.find((x) => x.id === sel.id)) : '') + ':' + s.project.openings.length + ':' + (sel.type === 'figure' ? s.project.figures.find((f) => f.id === sel.id)?.preset : '') + ':' + (sel.type === 'prop' ? JSON.stringify(s.project.props.find((x) => x.id === sel.id)) + JSON.stringify(s.project.models.map((m) => [m.mount, m.snapWall])) + modelSizes.size : '') + (sel.type === 'figure' ? JSON.stringify(s.project.figures.find((f) => f.id === sel.id)?.pos) + (s.project.figures.find((f) => f.id === sel.id)?.y ?? 0) : '');
  if (inspectorFor === sig) return;
  inspectorFor = sig;
  inspector.replaceChildren();
  /** A position: a slider for placing by eye (the model follows as you drag) and a box for exact feet. */
  const posField = (axis: 'x' | 'y' | 'z', v: number, onChange: (n: number) => void) => {
    const lab = el('label', `${axis.toUpperCase()} ft `, { className: 'pos-row', title: 'Moves the whole model; rotation and pose are unchanged' });
    // the slider spans the set with some room around it, and always includes where the model is now
    const bounds = sceneBounds(), mid = axis === 'x' ? bounds.cx : bounds.cz, reach = bounds.r + 1.5;
    const lo = axis === 'y' ? 0 : Math.min(v, mid - reach), hi = axis === 'y' ? Math.max(v, s.project.wallHeight + 0.6) : Math.max(v, mid + reach);
    const r = el('input', '', { type: 'range', min: String(Math.floor(ftValue(lo))), max: String(Math.ceil(ftValue(hi))), step: '0.05', ariaLabel: `${axis.toUpperCase()} position` });
    const box = el('input', '', { type: 'number', step: '0.25' });
    r.value = box.value = String(Math.round(ftValue(v) * 100) / 100);
    r.addEventListener('input', () => {
      box.value = r.value;
      const obj = sel.type === 'figure' ? figViews.get(sel.id) : propGroup.children.find((c) => c.userData.pick?.id === sel.id);
      if (obj) obj.position[axis] = fromFt(Number(r.value));
      updateHighlight();
    });
    r.addEventListener('change', () => onChange(fromFt(Number(r.value))));
    box.addEventListener('change', () => { const n = Number(box.value); if (Number.isFinite(n)) onChange(fromFt(n)); });
    lab.append(r, box);
    inspector.append(lab);
  };
  const edit = (fn: (pr: Project) => Project) => { const keep = store.getState().selection; store.getState().commit(fn); store.getState().select(keep); };
  if (sel.type === 'wall') {
    const w = s.project.walls.find((x) => x.id === sel.id); if (!w) return;
    inspector.append(el('span', `Wall · length ${fmtFt(wallLength(w))}`));
    const wallRow = (label: string, title: string, key: 'height' | 'thickness', min: number, max: number) => {
      const patched = (m: number) => s.project.walls.map((x) => (x.id === w.id ? { ...x, [key]: Math.max(min, m) } : x));
      inspector.append(lengthRow(label, title, w[key], min, max,
        (m) => { rebuildScene({ ...s.project, walls: patched(m) }); updateHighlight(); },
        (m) => edit((pr) => ({ ...pr, walls: patched(m) }))));
    };
    wallRow('Height', 'Wall height', 'height', fromFt(1), fromFt(20));
    wallRow('Thick', 'Wall thickness', 'thickness', fromFt(0.1), fromFt(3));
  } else if (sel.type === 'figure') {
    const f = s.project.figures.find((x) => x.id === sel.id); if (!f) return;
    const slider = (label: string, v: number, min: number, max: number, step: number, fmt: (n: number) => string, on: (n: number) => void) => {
      const lab = el('label', label + ' ');
      const r = el('input', '', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(v) });
      const out = el('span', fmt(v));
      r.addEventListener('input', () => { out.textContent = fmt(Number(r.value)); });
      r.addEventListener('change', () => on(Number(r.value)));
      lab.append(r, out);
      inspector.append(lab);
    };
    const who = el('select', '', { title: 'Who this is' });
    for (const [t, label] of [['female', 'Women'], ['male', 'Men'], ['child', 'Children']] as const) {
      const g = el('optgroup', '', { label });
      const all = [...CHARACTERS, ...[...installed].map((id) => characterById(id)!).filter(Boolean)];
      for (const c of all.filter((x) => x.type === t)) g.append(el('option', c.label, { value: c.id }));
      who.append(g);
    }
    who.value = characterOf(f).id;
    who.addEventListener('change', () => {
      const c = characterById(who.value)!;
      const [lo, hi] = HEIGHT_RANGE[c.type];
      const height = c.type === f.type ? f.height : DEFAULT_HEIGHT[c.type];
      updateFigure(f.id, { model: c.id, type: c.type, height: Math.min(hi, Math.max(lo, height)) });
      inspectorFor = ''; renderInspector();
    });
    inspector.append(who);
    // Whole-body position only: the pose and facing are left alone.
    posField('x', f.pos[0], (n) => updateFigure(f.id, { pos: [n, f.pos[1]] }));
    posField('y', f.y ?? 0, (n) => updateFigure(f.id, { y: Math.max(0, n) }));
    posField('z', f.pos[1], (n) => updateFigure(f.id, { pos: [f.pos[0], n] }));
    const [hMin, hMax] = HEIGHT_RANGE[f.type];
    slider('Height', f.height, hMin, hMax, 0.01, (n) => fmtFt(n), (n) => updateFigure(f.id, { height: n }));
    slider('Build', f.build, 0.8, 1.4, 0.02, (n) => `${Math.round(n * 100)}%`, (n) => updateFigure(f.id, { build: n }));
    slider('Facing', ((f.rot * 180) / Math.PI + 360) % 360, 0, 360, 5, (n) => `${Math.round(n)}°`, (n) => turnFigure(f.id, (n * Math.PI) / 180));
    // follow the slider as it is dragged
    inspector.lastElementChild!.querySelector('input')!.addEventListener('input', (e) => {
      const view = figViews.get(f.id); if (!view) return;
      const rot = (Number((e.target as HTMLInputElement).value) * Math.PI) / 180;
      const pos = turnAbout(f.pos, view.middle(), f.rot, rot);
      view.rotation.y = rot;
      view.position.set(pos[0], f.y ?? 0, pos[1]);
      updateHighlight();
    });
    const sel2 = el('select');
    const customs = s.project.customPoses;
    sel2.append(el('option', f.preset ? `Pose: ${f.preset}` : 'Pose…', { value: '' }));
    for (const name of Object.keys(PRESETS)) sel2.append(el('option', name, { value: `p:${name}` }));
    for (const c of customs) sel2.append(el('option', `★ ${c.name}`, { value: `c:${c.id}` }));
    sel2.addEventListener('change', () => {
      const v = sel2.value; if (!v) return;
      if (v.startsWith('p:')) updateFigure(f.id, { preset: v.slice(2), pose: presetPose(v.slice(2)) });
      else { const c = customs.find((x) => x.id === v.slice(2)); if (c) updateFigure(f.id, { preset: c.name, pose: c.pose }); }
    });
    const saveBtn = el('button', 'Save pose');
    saveBtn.onclick = () => {
      const name = prompt('Name for this pose?', 'My pose')?.trim();
      if (!name) return;
      const cur = store.getState().project.figures.find((x) => x.id === f.id)?.pose;
      if (!cur) return;
      const keep = store.getState().selection;
      store.getState().commit((pr) => ({ ...pr, customPoses: [...pr.customPoses, { id: crypto.randomUUID(), name, pose: cur }] }));
      store.getState().select(keep);
    };
    adv(saveBtn);
    inspector.append(sel2, saveBtn);
    // Per-joint rotation sliders (fallback to dragging). Clicking a body part picks its joint.
    const view = figViews.get(f.id);
    if (view) {
      const row = el('div', '', { className: 'joint-row' });
      const jSel = el('select');
      for (const j of JOINTS) jSel.append(el('option', j.label, { value: j.key }));
      jSel.value = sliderJoint;
      const sliders = el('span');
      const drawSliders = () => {
        sliders.replaceChildren();
        const angles = jointAngles(view, sliderJoint);
        const vals = angles.map((a) => a.value);
        angles.forEach((a, i) => {
          const lab = el('label', a.name + ' ');
          const r = el('input', '', { type: 'range', min: a.name === 'Bend' ? '0' : '-180', max: a.name === 'Bend' ? '150' : '180', step: '1', value: String(Math.round(a.value)) });
          r.addEventListener('input', () => { vals[i] = Number(r.value); setJointAngles(view, sliderJoint, vals); });
          r.addEventListener('change', () => {
            const cur = store.getState().project.figures.find((x) => x.id === f.id);
            if (cur) updateFigure(f.id, { pose: clonePose(view.pose), preset: cur.preset.endsWith('(edited)') ? cur.preset : `${cur.preset} (edited)` });
          });
          lab.append(r);
          sliders.append(lab);
        });
      };
      jSel.addEventListener('change', () => { sliderJoint = jSel.value as JointKey; drawSliders(); });
      drawSliders();
      row.append(el('span', 'Joint'), jSel, sliders);
      inspector.append(adv(row));
    }
  } else if (sel.type === 'light') {
    const l = s.project.lights.find((x) => x.id === sel.id); if (!l) return;
    buildLightControls(inspector, l);
  } else if (sel.type === 'opening') {
    const o = s.project.openings.find((x) => x.id === sel.id); if (!o) return;
    inspector.append(el('span', o.kind === 'door' ? 'Door' : 'Window'));
    const set = (patch: Partial<Opening>) => edit((pr) => ({ ...pr, openings: pr.openings.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) }));
    const w = s.project.walls.find((x) => x.id === o.wallId); if (!w) return;
    const len = wallLength(w);
    const fitted = (patch: Partial<Opening>) => fitOpening(o, patch, len, w.height, s.project.openings);
    const row = (label: string, title: string, value: number, min: number, max: number, patch: (m: number) => Partial<Opening>) =>
      inspector.append(lengthRow(label, title, value, min, max, (m) => {
        // show it in the wall while the slider moves; saved when it is let go
        const next = fitted(patch(m));
        rebuildScene({ ...s.project, openings: s.project.openings.map((x) => (x.id === o.id ? next : x)) });
        updateHighlight();
      }, (m) => { const { width, height, sill, t } = fitted(patch(m)); set({ width, height, sill, t }); }));
    row('W', 'Width', o.width, 0.3, len - 0.1, (m) => ({ width: m }));
    row('H', 'Height', o.height, 0.3, w.height - 0.02, (m) => ({ height: m }));
    row('Sill', 'Height of the bottom edge above the floor', o.sill, 0, w.height - 0.32, (m) => ({ sill: m }));
    row('Along', 'Distance along the wall to its near edge', o.t - o.width / 2, 0, len - o.width, (m) => ({ t: m + o.width / 2 }));
  } else {
    const p = s.project.props.find((x) => x.id === sel.id); if (!p) return;
    const entry = catalogEntry(p.kind);
    const model = modelOf(p.kind);
    inspector.append(el('span', `${entry ? entry.label : model?.name ?? 'Imported model'}`));
    const patchProp = (patch: Partial<typeof p>) => edit((pr) => ({ ...pr, props: pr.props.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) }));
    posField('x', p.pos[0], (n) => patchProp({ pos: [n, p.pos[1]] }));
    posField('y', p.y ?? 0, (n) => patchProp({ y: Math.max(0, n) }));
    posField('z', p.pos[1], (n) => patchProp({ pos: [p.pos[0], n] }));
    const nat = naturalOf(p.kind);
    if (nat) {
      const sz = p.size ?? nat;
      (['Width', 'Height', 'Depth'] as const).forEach((label, i) => {
        const resized = (feet: number): Size3 => { const next: Size3 = [...sz]; next[i] = Math.max(0.02, fromFt(feet)); return next; };
        const lab = el('label', `${label[0]} ft `, { className: 'pos-row', title: `${label} of this piece` });
        // room to triple the piece, and always past whatever it is now
        const r = el('input', '', { type: 'range', min: '0.1', max: String(Math.ceil(ftValue(Math.max(nat[i] * 3, sz[i] * 1.25, 1)))), step: '0.05', ariaLabel: label });
        const box = el('input', '', { type: 'number', step: '0.25', min: '0.05' });
        r.value = box.value = String(Math.round(ftValue(sz[i]) * 100) / 100);
        r.addEventListener('input', () => {
          box.value = r.value;
          const obj = propGroup.children.find((c) => c.userData.pick?.id === p.id);
          if (obj) applyPropSize(obj, p.kind, resized(Number(r.value)));
          updateHighlight();
        });
        r.addEventListener('change', () => patchProp({ size: resized(Number(r.value)) }));
        box.addEventListener('change', () => { if (Number(box.value) > 0) patchProp({ size: resized(Number(box.value)) }); });
        lab.append(r, box);
        inspector.append(lab);
      });
      if (p.size) { const rs = el('button', 'Reset size'); rs.onclick = () => patchProp({ size: undefined }); inspector.append(rs); }
    }
    if (model) {
      const setModel = (patch: Partial<typeof model>) => edit((pr) => ({ ...pr, models: pr.models.map((m) => (m.id === model.id ? { ...m, ...patch } : m)) }));
      const ms = el('select', '', { title: 'Where this model sits' });
      for (const [v, t] of [['floor', 'On floor'], ['wall', 'On wall'], ['ceiling', 'On ceiling']]) ms.append(el('option', t, { value: v }));
      ms.value = model.mount ?? 'floor';
      ms.addEventListener('change', () => setModel({ mount: ms.value as 'floor' | 'wall' | 'ceiling' }));
      inspector.append(ms);
      if ((model.mount ?? 'floor') === 'floor') {
        const sw = el('label', 'Snap to wall ');
        const cb = el('input', '', { type: 'checkbox' }); cb.checked = model.snapWall !== false;
        cb.addEventListener('change', () => setModel({ snapWall: cb.checked }));
        sw.append(cb); inspector.append(sw);
      }
    }
    const rot = (d: number) => edit((pr) => ({ ...pr, props: pr.props.map((x) => (x.id === p.id ? { ...x, rot: x.rot + d } : x)) }));
    const l = el('button', '⟲ 15°'); l.onclick = () => rot(Math.PI / 12);
    const r = el('button', '⟳ 15°'); r.onclick = () => rot(-Math.PI / 12);
    inspector.append(l, r);
  }
  const del = el('button', 'Delete'); del.onclick = deleteSelected;
  inspector.append(del);
}

const s0 = () => store.getState();
/** Move the selected item or person along the floor, relative to the way the view faces. */
function nudge(key: string, step: number) {
  const sel = s0().selection!;
  const f = cam.getWorldDirection(new THREE.Vector3());
  const fwd: Vec2 = Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z) || -1];
  const d: Vec2 = key === 'ArrowUp' ? fwd : key === 'ArrowDown' ? [-fwd[0], -fwd[1]] : key === 'ArrowRight' ? [-fwd[1], fwd[0]] : [fwd[1], -fwd[0]];
  const move = <T extends { id: string; pos: Vec2 }>(x: T): T => (x.id === sel.id ? { ...x, pos: [x.pos[0] + d[0] * step, x.pos[1] + d[1] * step] } : x);
  s0().commit((pr) => (sel.type === 'prop' ? { ...pr, props: pr.props.map(move) } : { ...pr, figures: pr.figures.map(move) }));
  s0().select(sel);
}
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? store.getState().redo() : store.getState().undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); store.getState().redo(); return; }
  if (mod) return;
  if (e.key === 'Escape') { document.querySelectorAll<HTMLButtonElement>('#furniture-panel .close, #people-panel .close, #rooms-panel .close').forEach((b) => { if (b.offsetParent || b.closest<HTMLElement>('[id$=panel]')!.style.display !== 'none') b.click(); }); stopDrawing(); setCastAdd(null); store.getState().select(null); }
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
  else if (e.key.startsWith('Arrow') && (s0().selection?.type === 'prop' || s0().selection?.type === 'figure') && !(e.target as HTMLElement).closest('dialog, button')) {
    e.preventDefault();
    nudge(e.key, e.shiftKey ? 0.3048 : 0.0762);
  }
  else if (k === '1') setMode('build');
  else if (k === '2') setMode('cast');
  else if (k === '3') setMode('camera');
  else if (k === 'g') store.getState().toggleSnap();
  else if (k === '[' && s0().mode === 'camera') isoYaw -= 90;
  else if (k === ']' && s0().mode === 'camera') isoYaw += 90;
  else if (k === 'c') store.getState().toggleCutaway();
  else if (k === 'r') {
    const s = store.getState();
    if (s.mode === 'cast' && s.selection?.type === 'figure') {
      const f = s.project.figures.find((x) => x.id === s.selection!.id);
      if (f) turnFigure(f.id, f.rot + Math.PI / 12);
    } else if (s.tool === 'prop') { ghostRot += Math.PI / 12; updateTool(); }
    else if (s.selection?.type === 'prop') {
      const id = s.selection.id;
      s.commit((pr) => ({ ...pr, props: pr.props.map((x) => (x.id === id ? { ...x, rot: x.rot + Math.PI / 12 } : x)) }));
      s.select({ type: 'prop', id });
    }
  } else if (k === 'v') store.getState().setTool('select');
  else if (k === 'w') store.getState().setTool('wall');
  else if (k === 'd') store.getState().setTool('door');
  else if (k === 'n') store.getState().setTool('window');
  else if (k === 'p') store.getState().setTool('prop');
  else if (k === 'l') store.getState().setTool('light');
});

function syncUi() {
  const s = store.getState();
  modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === s.mode));
  toolBtns.forEach((b, t) => b.classList.toggle('active', t === s.tool));
  snapBtn.classList.toggle('active', s.snapOn);
  cutBtn.classList.toggle('active', s.cutaway);
  tools.style.display = s.mode === 'build' ? '' : 'none';
  roomCard.style.display = viewCard.style.display = s.mode === 'build' ? '' : 'none';
  toolCard.style.display = s.mode === 'build' && (s.tool === 'prop' || s.tool === 'light' || s.tool === 'door' || s.tool === 'window') ? '' : 'none';
  syncOpeningSize(s.mode === 'build' ? s.tool : '');
  castCard.style.display = s.mode === 'cast' && s.selection?.type !== 'figure' ? '' : 'none';
  (document.getElementById('undo') as HTMLButtonElement).disabled = !s.past.length;
  (document.getElementById('redo') as HTMLButtonElement).disabled = !s.future.length;
  emptyCard.style.display = s.mode === 'build' && isEmptyProject(s.project) && !start ? '' : 'none';
  controls.enabled = s.mode !== 'camera' && !holding();
  rigMarker.visible = s.mode === 'camera';
  // The placing preview follows a cursor, so a finger has no use for it; it must never reach the camera's picture.
  if (castGhost) castGhost.visible = s.mode === 'cast' && !document.body.classList.contains('touch');
  castTools.style.display = s.mode === 'cast' ? 'flex' : 'none';
  if (s.mode !== 'cast' && peoplePanel.style.display !== 'none') showPeople(false);
  castTools.querySelectorAll('button[data-fig]').forEach((b: HTMLButtonElement) => b.classList.toggle('active', b.dataset.fig === castAdd));
  rh.inp.value = String(ftValue(s.project.wallHeight));
  const opts = [...CATALOG.map((c) => [c.key, c.label]), ...s.project.models.map((m) => [`model:${m.id}`, `★ ${m.name}`])];
  if (propSel.options.length !== opts.length) propSel.replaceChildren(...opts.map(([v, l]) => el('option', l, { value: v })));
  propSel.value = s.propKind;
  propSel.style.display = s.tool === 'prop' ? '' : 'none';
  lightSel.style.display = lightShape.style.display = s.tool === 'light' ? '' : 'none';
  if (s.mode !== 'build') hideGhosts();
  if (s.mode === 'cast') status.textContent = castAdd ? `Click the floor to place a ${castAdd === 'male' ? 'man' : castAdd === 'female' ? 'woman' : 'child'} · Esc cancels` : 'Click a person to select · drag to move · R turns · drag empty space to turn the view';
  else if (s.mode === 'camera') status.textContent = 'Drag the camera or its aim dot in the top-down view · ⤢ swaps panels';
  else if (s.mode !== 'build') status.textContent = '';
  else updateTool();
  renderInspector();
}

// ---------- Room scan backdrop ----------
// The scan is split into the room shell (floor, ceiling, one part per wall) and solid objects, so walls can be cut
// away depending on the view while furniture and clutter always stay opaque.
const scanGroup = new THREE.Group();
scene.add(scanGroup);
let scanKey = '';
let scanReady = ''; // key of the scan currently parsed into scanSrc
let scanSize = new THREE.Vector3(1, 1, 1); // model units
const scanMats: THREE.Material[] = []; // every active scan material (for clipping)
const scanShellMats: THREE.Material[] = []; // shell only (for the wall opacity setting)
const scanClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
renderer.localClippingEnabled = true;

type ScanMat = THREE.Material | THREE.Material[];
interface ScanSrc { geo: THREE.BufferGeometry; lit: ScanMat; flat: ScanMat }
interface ScanPart { mesh: THREE.Mesh; kind: 'object' | 'floor' | 'ceiling' | 'wall'; shell: boolean; lit: ScanMat; flat: ScanMat; outward?: THREE.Vector3; center?: THREE.Vector3; /** a plain fill-in, shown only when objects are removed */ patch?: boolean }
let scanSrc: ScanSrc[] = [];
let scanParts: ScanPart[] = [];
let scanPartsKey = '';
let scanInfo = { walls: 0, floor: false, ceiling: false, ceilingM: null as number | null, shellTris: 0, objectTris: 0 };
let scanWallRuns: { a: Vec2; b: Vec2 }[] = []; // detected walls, in the scan group's own units
let scanFloor = 0; // the detected floor's height, same units; the lowest point when none was found

/** Clip the scan in the editing views; the camera's own view always sees it whole. */
function setScanClip(on: boolean) {
  const sc = store.getState().project.scan;
  const active = on && !!sc && (sc.clipY ?? 0) > 0;
  if (sc) scanClip.constant = (sc.clipY ?? 0) + sc.offset[1];
  for (const m of scanMats) m.clippingPlanes = active ? [scanClip] : null;
}

async function parseScan(sc: RoomScan): Promise<THREE.Object3D> {
  const res = await fetch(sc.dataUrl);
  if (sc.format === 'obj') return new OBJLoader().parse(await res.text());
  const buf = await res.arrayBuffer();
  if (sc.format === 'usdz') return new USDLoader().parse(buf); // handles USDA/USDC inside USDZ, metersPerUnit and Z-up
  return new Promise((ok, no) => loader.parse(buf, '', (g) => ok(g.scene), no));
}

const triCountOf = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const cloneMat = (m: ScanMat): ScanMat => (Array.isArray(m) ? m.map((x) => x.clone()) : m.clone());

/** The typical colour of the scan's texture at some of its vertices. */
function scanColour(src: ScanSrc, ids: number[]): THREE.Color {
  const flat = (Array.isArray(src.flat) ? src.flat[0] : src.flat) as THREE.MeshBasicMaterial;
  const uv = src.geo.attributes.uv, img = flat.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!uv || !img || !ids.length) return flat.color.clone().multiplyScalar(0.7);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, 256, 256);
  const px = x.getImageData(0, 0, 256, 256).data;
  const wrap = (v: number) => Math.min(255, Math.floor((v - Math.floor(v)) * 256));
  const samples: number[][] = [];
  for (let k = 0; k < ids.length; k += Math.max(1, Math.floor(ids.length / 1500))) {
    const v = uv.getY(ids[k]);
    const at = (wrap(flat.map!.flipY ? 1 - v : v) * 256 + wrap(uv.getX(ids[k]))) * 4;
    samples.push([px[at], px[at + 1], px[at + 2]]);
  }
  const [r, g, b] = medianColour(samples);
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

/** The scanned room's floor outline (model units) and ceiling height (metres), when walls were found. */
let scanRoom: { outline: [number, number][]; height: number | null } | null = null;
/** Replace the scan with ordinary walls of the same shape: no clutter, and doors and windows can be added. */
function makeBlankRoom() {
  const s = store.getState(), sc = s.project.scan;
  if (!sc || !scanRoom) return;
  scanGroup.updateMatrixWorld(true);
  const corners = scanRoom.outline.map(([x, z]): Vec2 => {
    const w = scanGroup.localToWorld(new THREE.Vector3(x, 0, z));
    return [w.x, w.z];
  });
  const height = scanRoom.height ?? s.project.wallHeight;
  const walls: Wall[] = corners.map((a, i) => ({ id: crypto.randomUUID(), a, b: corners[(i + 1) % corners.length], height, thickness: fromFt(0.5) }))
    .filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0.1);
  s.commit((pr) => ({ ...pr, wallHeight: height, walls: [...pr.walls, ...walls], scan: pr.scan && { ...pr.scan, visible: false } }));
  toast('Made a blank room and hid the scan.', { action: { label: 'Undo', run: () => store.getState().undo() } });
}

/** Plain floor, walls and ceiling just behind the scanned ones, so gaps show a surface instead of nothing. */
function addPatches(src: ScanSrc, seg: ReturnType<typeof segmentRoom>, scale: number, floorIds: number[], wallIds: number[], ceilingIds: number[]) {
  if (!seg.walls.length || seg.floorY === null) return;
  const floorY = seg.floorY, topY = seg.ceilingY ?? floorY + 2.5;
  const fp = footprint(seg.walls);
  scanRoom = { outline: fp.floor.map(([x, z]) => [x / scale, z / scale]), height: seg.ceilingY === null ? null : seg.ceilingY - floorY };
  const add = (geo: THREE.BufferGeometry, colour: THREE.Color, kind: ScanPart['kind'], extra: Partial<ScanPart> = {}) => {
    geo.scale(1 / scale, 1 / scale, 1 / scale);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const flat = new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide });
    const lit = new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.9 });
    const mesh = new THREE.Mesh(geo, flat);
    mesh.receiveShadow = true;
    scanGroup.add(mesh);
    scanParts.push({ mesh, kind, shell: true, lit, flat, patch: true, ...extra });
  };
  const shape = new THREE.Shape(fp.floor.map(([x, z]) => new THREE.Vector2(x, z)));
  const slab = (y: number) => new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, y, 0);
  add(slab(floorY - 0.05), scanColour(src, floorIds), 'floor');
  if (seg.ceilingY !== null) add(slab(seg.ceilingY + 0.05), scanColour(src, ceilingIds), 'ceiling');
  const wallColour = scanColour(src, wallIds);
  seg.walls.forEach((w, i) => {
    const [a, b] = fp.walls[i];
    const ox = w.outward[0] * 0.07, oz = w.outward[1] * 0.07;
    const g = new THREE.BufferGeometry();
    const at = (p: [number, number], y: number) => [p[0] + ox, y, p[1] + oz];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...at(a, floorY), ...at(b, floorY), ...at(b, topY), ...at(a, floorY), ...at(b, topY), ...at(a, topY)], 3));
    // a slightly different shade per wall, so corners can be seen in the unlit view
    add(g, wallColour.clone().multiplyScalar(1 - (i % 2) * 0.1), 'wall', { outward: new THREE.Vector3(w.outward[0], 0, w.outward[1]), center: new THREE.Vector3(w.center[0] / scale, w.center[1] / scale, w.center[2] / scale) });
  });
}

/** Make the meshes from the baked source: segment the dominant mesh into shell parts and objects. */
function buildScanParts(scale: number, separate: boolean) {
  scanRoom = null;
  for (const p of scanParts) if (p.mesh.geometry !== p.mesh.userData.srcGeo) p.mesh.geometry.dispose();
  scanGroup.clear(); scanParts = []; shadowCatchers.length = 0;
  scanInfo = { walls: 0, floor: false, ceiling: false, ceilingM: null, shellTris: 0, objectTris: 0 }; scanWallRuns = []; scanFloor = 0;
  const counts = scanSrc.map((x) => triCountOf(x.geo));
  const total = counts.reduce((a, b) => a + b, 0);
  const top = counts.indexOf(Math.max(...counts, 0));
  // Only a scan whose triangles are mostly one mesh is a fused "soup"; separate meshes are already objects.
  const soup = separate && top >= 0 && counts[top] >= 2000 && counts[top] >= 0.7 * total ? top : -1;
  const add = (src: ScanSrc, geo: THREE.BufferGeometry, kind: ScanPart['kind'], extra: Partial<ScanPart> = {}) => {
    const shell = kind !== 'object';
    const lit = shell ? cloneMat(src.lit) : src.lit, flat = shell ? cloneMat(src.flat) : src.flat;
    const mesh = new THREE.Mesh(geo, flat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.srcGeo = src.geo;
    scanGroup.add(mesh);
    scanParts.push({ mesh, kind, shell, lit, flat, ...extra });
  };
  scanSrc.forEach((src, si) => {
    if (si !== soup) { add(src, src.geo, 'object'); scanInfo.objectTris += counts[si]; return; }
    let floorIds: number[] = [], ceilingIds: number[] = [];
    const wallIds: number[] = [];
    const geo = src.geo, idx = geo.index?.array ?? null;
    const seg = segmentRoom(geo.attributes.position.array, idx, scale);
    scanInfo.ceilingM = seg.ceilingY;
    scanWallRuns = seg.walls.map((w) => ({ a: [w.a[0] / scale, w.a[1] / scale] as Vec2, b: [w.b[0] / scale, w.b[1] / scale] as Vec2 }));
    scanFloor = seg.floorY === null ? 0 : seg.floorY / scale;
    scanInfo.walls = seg.walls.length; scanInfo.floor = seg.floorY !== null; scanInfo.ceiling = seg.ceilingY !== null;
    const buckets = new Map<number, number[]>();
    for (let t = 0; t < seg.labels.length; t++) {
      const l = seg.labels[t];
      let b = buckets.get(l); if (!b) buckets.set(l, (b = []));
      for (let k = 0; k < 3; k++) b.push(idx ? idx[3 * t + k] : 3 * t + k);
    }
    for (const [label, ids] of buckets) {
      const g = new THREE.BufferGeometry();
      for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.attributes[name]);
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(ids), 1));
      g.computeBoundingSphere();
      if (label === OBJECT) { add(src, g, 'object'); scanInfo.objectTris += ids.length / 3; continue; }
      scanInfo.shellTris += ids.length / 3;
      if (label === FLOOR) { floorIds = ids; add(src, g, 'floor'); }
      else if (label === CEILING) { ceilingIds = ids; add(src, g, 'ceiling'); }
      else {
        wallIds.push(...ids.filter((_, i) => i % 9 === 0));
        const w = seg.walls[label - WALL0];
        add(src, g, 'wall', { outward: new THREE.Vector3(w.outward[0], 0, w.outward[1]), center: new THREE.Vector3(w.center[0] / scale, w.center[1] / scale, w.center[2] / scale) });
      }
    }
    addPatches(src, seg, scale, floorIds, wallIds, ceilingIds);
  });
}

/** Swap every scan mesh between its lit and flat materials and collect the active ones. */
function applyScanLighting() {
  scanMats.length = 0; scanShellMats.length = 0;
  for (const p of scanParts) {
    p.mesh.material = p.flat;
    for (const mt of Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material]) { scanMats.push(mt); if (p.shell) scanShellMats.push(mt); }
    const shade = shadowCatcher(p.mesh);
    shade.userData.wanted = true;
    shade.visible = renderer.shadowMap.enabled;
    scanMats.push(shade.material as THREE.Material); // cut away with the rest
  }
}

/**
 * The scan's texture already holds the light it was captured in. To let the set's lights act on it without washing it
 * out, their strength becomes a multiplier on that texture: about a third where none reaches, levelling off a little
 * above the original where they are strong, and taking their colour.
 */
function relitFrom(flat: THREE.MeshBasicMaterial): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ map: flat.map, color: flat.color, vertexColors: flat.vertexColors, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      // work out the light on a white surface, then lay the captured colour back over it
      .replace('#include <color_fragment>', '#include <color_fragment>\n  vec3 captured = diffuseColor.rgb;\n  diffuseColor.rgb = vec3(1.0);')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `vec3 arriving = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  float strength = dot(arriving, vec3(0.2126, 0.7152, 0.0722));
  vec3 hue = strength > 0.0001 ? arriving / strength : vec3(1.0);
  vec3 outgoingLight = captured * (0.35 + 0.95 * (1.0 - exp(-strength / 2.0))) * mix(vec3(1.0), hue, 0.85);`);
  };
  return m;
}
/** Swap the scan to its shaded form for one rendering; returns how to put it back. */
function relightScan(): () => void {
  if (store.getState().project.scan?.relight === false) return () => {};
  const back: (() => void)[] = [];
  for (const p of scanParts) {
    const mesh = p.mesh, was = mesh.material, shade = mesh.userData.shade as THREE.Mesh | undefined, shown = shade?.visible ?? false;
    const relit = (mesh.userData.relit ??= new Map<THREE.Material, THREE.Material>()) as Map<THREE.Material, THREE.Material>;
    const swap = (m: THREE.Material) => { let r = relit.get(m); if (!r) relit.set(m, (r = relitFrom(m as THREE.MeshBasicMaterial))); return r; };
    mesh.material = Array.isArray(was) ? was.map(swap) : swap(was);
    if (shade) shade.visible = false; // the shaded scan takes shadows itself
    back.push(() => { mesh.material = was; if (shade) shade.visible = shown; });
  }
  return () => back.forEach((f) => f());
}

/**
 * The scan is normally drawn with the lighting baked into its texture, which cannot show a shadow. This lays an
 * invisible copy of the surface over it that draws nothing but the shadows falling there.
 */
const shadowCatchers: THREE.Mesh[] = [];
function shadowCatcher(mesh: THREE.Mesh): THREE.Mesh {
  if (mesh.userData.shade) return mesh.userData.shade;
  const mat = new THREE.ShadowMaterial({ opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shade = new THREE.Mesh(mesh.geometry, mat);
  shade.receiveShadow = true;
  shade.raycast = () => {};
  shade.onBeforeRender = () => { mat.opacity = 0.45 * ((mesh.material as THREE.Material).opacity ?? 1); }; // fade with the wall
  mesh.add(shade);
  mesh.userData.shade = shade;
  shadowCatchers.push(shade);
  return shade;
}

/** Opacity applies to the room shell only; objects stay solid. */
function setScanOpacity(a: number) {
  for (const m of scanShellMats) { m.transparent = a < 1; m.opacity = a; m.depthWrite = a >= 1; m.needsUpdate = true; }
}

const _q = new THREE.Vector3(), _w = new THREE.Vector3();
/**
 * Show or hide the scan's shell for a view. Objects and the floor are never touched.
 *  solid: the camera's own view, everything.
 *  edit:  the orbit view, same rule as the drawn walls: all walls within CUTAWAY_MIN_TILT_DEG of top-down, past that
 *         the walls the camera is outside of hide. The ceiling hides whenever the camera is above it.
 *  top:   plan view, walls flattened, no ceiling.
 *  iso:   walls facing `dir` hide, no ceiling.
 */
const setScanCut = (m: THREE.Mesh, cut: boolean) => { m.userData.cut = cut; fadeMesh(m, cut); };
function applyScanView(mode: 'solid' | 'edit' | 'top' | 'iso', camPos?: THREE.Vector3, dir?: THREE.Vector3) {
  if (!scanParts.length) return;
  const sc = store.getState().project.scan;
  const cut = store.getState().cutaway && (sc?.separate !== false);
  const s = scanGroup.scale.x, q = scanGroup.quaternion;
  const ceilY = scanParts.find((p) => p.kind === 'ceiling')?.mesh.geometry.boundingSphere?.center.y ?? Infinity;
  const tilt = (controls.getPolarAngle() * 180) / Math.PI;
  for (const p of scanParts) {
    const m = p.mesh;
    m.scale.y = 1;
    const removed = !!sc?.hideObjects && scanInfo.walls > 0; // objects can be left out, everywhere
    m.visible = p.patch ? removed : p.shell || !removed;
    let fade = false;
    if (!p.shell || mode === 'solid') { setScanCut(m, false); continue; }
    if (p.kind === 'ceiling') { // never over the plan or isometric panels, or when looking down from above
      m.visible = m.visible && mode === 'edit' && (!camPos || camPos.y - scanGroup.position.y <= ceilY * s); continue; }
    if (p.kind !== 'wall') { setScanCut(m, false); continue; }
    if (mode === 'top') { m.scale.y = 0.04; setScanCut(m, false); continue; }
    if (!cut) { setScanCut(m, false); continue; }
    _w.copy(p.outward!).applyQuaternion(q);
    if (mode === 'edit') {
      if (tilt < CUTAWAY_MIN_TILT_DEG || !camPos) { setScanCut(m, false); continue; }
      _q.copy(p.center!).multiplyScalar(s).applyQuaternion(q).add(scanGroup.position);
      fade = _w.dot(camPos.clone().sub(_q)) > 0;
    } else if (dir) {
      fade = _w.dot(dir) > 0;
    }
    setScanCut(m, fade);
    if (p.patch && fade) m.visible = false; // a second faded layer would look more solid than the rest
  }
}

async function syncScan(p: Project) {
  const sc = p.scan;
  if (!sc) { scanKey = ''; scanReady = ''; scanPartsKey = ''; scanSrc = []; scanGroup.clear(); scanParts = []; scanMats.length = 0; scanShellMats.length = 0; return; }
  const key = sc.dataUrl.length + ':' + sc.dataUrl.slice(-64);
  if (key !== scanKey) {
    scanKey = key; scanPartsKey = '';
    scanGroup.clear(); scanParts = []; scanMats.length = 0; scanShellMats.length = 0; scanSrc = [];
    try {
      const obj = await parseScan(sc);
      if (scanKey !== key) return;
      const box = new THREE.Box3().setFromObject(obj);
      const c = box.getCenter(new THREE.Vector3());
      scanSize = box.getSize(new THREE.Vector3());
      obj.position.set(-c.x, -box.min.y, -c.z); // footprint centred, floor at y = 0
      obj.updateMatrixWorld(true);
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); // bake the node transforms into the vertices
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) mt.side = THREE.DoubleSide;
        // Unlit twin: shows the texture exactly as scanned (its lighting is already baked in).
        const flat = mats.map((mt) => {
          const src = mt as THREE.MeshStandardMaterial;
          return new THREE.MeshBasicMaterial({ map: src.map ?? null, color: src.color ?? 0xffffff, vertexColors: !!src.vertexColors, side: THREE.DoubleSide });
        });
        scanSrc.push({ geo, lit: m.material, flat: Array.isArray(m.material) ? flat : flat[0] });
      });
      scanReady = key;
      syncScanPanel();
    } catch (err) {
      toast('Could not read that scan file: ' + (err instanceof Error ? err.message : err), { error: true });
      return;
    }
  }
  const now = store.getState().project.scan;
  if (!now) return;
  const sep = now.separate !== false;
  if (now.scale === 0) {
    // First import: the file is parsed, so pick units from its size, find the walls, and store the defaults.
    if (scanReady !== scanKey) return; // still parsing; the load path will come back here
    const long = Math.max(scanSize.x, scanSize.y, scanSize.z);
    const scale = guessScanScale(long);
    buildScanParts(scale, sep); scanPartsKey = `${scale}:${sep}:${scanReady}`;
    // With a detected ceiling the shell cuts itself away, so no manual clip. Otherwise cut just below the top.
    const clipY = scanInfo.ceiling ? 0 : Math.round(scanSize.y * scale * 0.92 * 100) / 100;
    const square = alignScan(scanWallRuns, scanFloor, scale, now, store.getState().project.gridStep);
    store.getState().commit((pr) => (pr.scan ? { ...pr, scan: { ...pr.scan, ...square, scale, clipY, opacity: 1 } } : pr));
    return;
  }
  if (scanReady !== scanKey) return;
  const pk = `${now.scale}:${sep}:${scanReady}`;
  if (pk !== scanPartsKey) { buildScanParts(now.scale, sep); scanPartsKey = pk; syncScanPanel(); }
  scanGroup.visible = now.visible && now.scale > 0;
  scanGroup.scale.setScalar(now.scale || 1);
  scanGroup.rotation.y = (now.rotY * Math.PI) / 180;
  scanGroup.position.set(now.offset[0], now.offset[1], now.offset[2]);
  applyScanLighting();
  setScanOpacity(store.getState().mode === 'camera' ? 1 : now.opacity);
  setScanClip(true);
}

const scanBtn = el('button', 'Import scan');
iconButton(scanBtn, 'scan');
scanBtn.title = 'GLB, OBJ or USDZ from an iPhone LiDAR scanning app (Polycam, Scaniverse, 3d Scanner App…)';
scanBtn.addEventListener('click', () => pickFile('.glb,.gltf,.obj,.usdz,.usdc,.usda,.usd', async (f) => {
  try {
    const dataUrl = await readDataUrl(f);
    const scan: RoomScan = { name: f.name, format: scanFormatOf(f.name), dataUrl, scale: 0, rotY: 0, offset: [0, 0, 0], opacity: 1, visible: true };
    store.getState().commit((pr) => ({ ...pr, scan }));
  } catch { toast(`Could not read ${f.name}. Check that it has finished downloading to this computer.`, { error: true }); }
}));
adv(scanBtn);
tools.append(scanBtn);

const scanPanel = el('div'); scanPanel.id = 'scan-panel';
document.getElementById('side')!.append(scanPanel);
let scanPanelSig = '';
function syncScanPanel() {
  const s = store.getState(), sc = s.project.scan;
  const show = !!sc && sc.scale > 0 && s.mode !== 'cast';
  scanPanel.style.display = show ? '' : 'none';
  const sig = sc ? JSON.stringify({ ...sc, dataUrl: sc.dataUrl.length, size: scanSize.toArray(), info: scanInfo }) : '';
  if (!show || sig === scanPanelSig) return;
  scanPanelSig = sig;
  scanPanel.replaceChildren();
  if (!sc) return;
  const num = (label: string, v: number, range: [number, number, number], step: number, on: (n: number) => void, min?: number, advanced = false) => {
    const lab = el('label', label + ' ');
    if (advanced) adv(lab);
    const i = el('input', '', { type: 'number', step: String(step), value: String(Math.round(v * 1000) / 1000) });
    if (min !== undefined) i.min = String(min);
    i.addEventListener('change', () => { const n = Number(i.value); if (Number.isFinite(n)) on(n); });
    lab.append(i); scanPanel.append(lab);
    withSlider(i, ...range);
  };
  const patch = (d: Partial<RoomScan>) => store.getState().commit((pr) => (pr.scan ? { ...pr, scan: { ...pr.scan, ...d } } : pr));
  scanPanel.append(el('b', `Room scan: ${sc.name}`));
  const long = Math.max(scanSize.x, scanSize.y, scanSize.z) * sc.scale;
  // resize about the world's origin, so that a floor at level 0 and walls on the grid stay put
  const resize = (scale: number) => patch({ scale, offset: sc.offset.map((v) => (v * scale) / sc.scale) as RoomScan['offset'] });
  num('Longest side (ft)', ftValue(long), [1, 100, 0.25], 0.25, (n) => { if (n > 0) resize(rescaleToLength(sc.scale, long, fromFt(n))); }, 0.1);
  num('Scale (ft/unit)', ftValue(sc.scale), [0.01, ftValue(sc.scale) * 3, 0.01], 0.001, (n) => { if (n > 0) resize(fromFt(n)); }, 0.0001, true);
  num('Rotate °', sc.rotY, [-180, 180, 1], 5, (n) => patch({ rotY: n }));
  num('Shift x (ft)', ftValue(sc.offset[0]), [-50, 50, 0.1], 0.25, (n) => patch({ offset: [fromFt(n), sc.offset[1], sc.offset[2]] }), undefined, true);
  num('Shift z (ft)', ftValue(sc.offset[2]), [-50, 50, 0.1], 0.25, (n) => patch({ offset: [sc.offset[0], sc.offset[1], fromFt(n)] }), undefined, true);
  num('Hide above (ft, 0 = off)', ftValue(sc.clipY ?? 0), [0, 20, 0.1], 0.25, (n) => patch({ clipY: Math.max(0, fromFt(n)) }), 0);
  num('Floor height (ft)', ftValue(sc.offset[1]), [-10, 10, 0.05], 0.05, (n) => patch({ offset: [sc.offset[0], fromFt(n), sc.offset[2]] }), undefined, true);
  const align = el('button', 'Align to grid and floor', { title: 'Turns the walls to run along the grid and puts the scanned floor at level 0' });
  align.onclick = () => patch(alignScan(scanWallRuns, scanFloor, sc.scale, sc, store.getState().project.gridStep));
  scanPanel.append(align);
  scanPanel.append(el('small', scanInfo.walls || scanInfo.floor ? `Found ${scanInfo.walls} wall${scanInfo.walls === 1 ? '' : 's'}${scanInfo.floor ? ', floor' : ''}${scanInfo.ceiling ? ', ceiling' : ''}. ${sc.hideObjects ? ' Objects are removed.' : ' Furniture and clutter stay solid.'}` : 'No walls detected: treated as one solid object.'));
  if (scanInfo.walls > 0) {
    const strip = el('button', sc.hideObjects ? 'Put objects back' : 'Remove objects, keep walls');
    strip.title = 'Hides furniture and clutter in every view and in shots. The scan itself is not changed.';
    strip.onclick = () => patch({ hideObjects: !sc.hideObjects });
    scanPanel.append(strip);
    if (scanRoom) {
      const blank = el('button', 'Make a blank room this size');
      blank.title = 'Builds plain walls with the scan’s outline and ceiling height, and hides the scan. Undo brings it back.';
      blank.onclick = makeBlankRoom;
      scanPanel.append(blank);
    }
  } else scanPanel.append(el('small', 'Removing objects needs walls to be detected in the scan.'));
  const op = el('label', sc.separate === false ? 'Opacity ' : 'Wall opacity ');
  const r = el('input', '', { type: 'range', min: '0.1', max: '1', step: '0.05', value: String(sc.opacity) });
  r.addEventListener('change', () => patch({ opacity: Number(r.value) }));
  op.append(r); scanPanel.append(op);
  const sepRow = el('label', 'Detect walls vs objects ');
  const sepBox = el('input', '', { type: 'checkbox' });
  sepBox.checked = sc.separate !== false;
  sepBox.addEventListener('change', () => patch({ separate: sepBox.checked }));
  sepRow.append(sepBox); scanPanel.append(adv(sepRow));
  const litRow = el('label', 'Lights shade the scan ', { title: 'In the camera view and in shots, your lights brighten, tint and shadow the scan' });
  const litBox = el('input', '', { type: 'checkbox' });
  litBox.checked = sc.relight !== false;
  litBox.addEventListener('change', () => patch({ relight: litBox.checked }));
  litRow.append(litBox); scanPanel.append(adv(litRow));
  const row = el('div');
  const vis = el('button', sc.visible ? 'Hide' : 'Show'); vis.onclick = () => patch({ visible: !sc.visible });
  const del = el('button', 'Remove scan'); del.onclick = () => store.getState().commit((pr) => ({ ...pr, scan: null }));
  row.append(vis, del); scanPanel.append(row);
  scanPanel.append(el('small', 'Scale is feet per model unit; set “Longest side” from a tape measure so walls and lenses match reality.'));
}

// ---------- Lights, look pass, shadows ----------
const lookPipeline = new LookPipeline(renderer);
const lookOf = (): Look => store.getState().project.look;
const shadowsWanted = () => lookOf().shadows && !lookOf().fast;
let shadowsApplied = false;

/** Shadow maps are costly, so they follow the Shadows switch and are off in fast preview. */
function setShadows(on: boolean) {
  if (on === shadowsApplied && renderer.shadowMap.enabled === on) return;
  shadowsApplied = on;
  renderer.shadowMap.enabled = on;
  renderer.shadowMap.type = THREE.PCFShadowMap; // the kind whose blur radius is adjustable
  for (const c of shadowCatchers) c.visible = on && c.userData.wanted;
  userLights.traverse((o) => { if ((o as THREE.Light).isLight && 'castShadow' in o) (o as THREE.Light).castShadow = on; });
  scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; }); });
}

const lightBodies = new Map<string, THREE.Object3D>();
const gizmoMat = (hex: number) => new THREE.MeshBasicMaterial({ color: hex });

function lightColor(kelvin: number): THREE.Color {
  const [r, g, b] = kelvinToRgb(kelvin);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

// Brightness per unit of the intensity slider, tuned so 1.0 lights a small room evenly at the reference exposure.
const BASE = { point: 22, spot: 90, directional: 3.2 };

function rebuildLights(p: Project) {
  for (const g of [userLights, lightGizmos]) for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); }
  lightBodies.clear();
  for (const l of p.lights) {
    const col = lightColor(l.kelvin);
    if (l.tint) col.multiply(new THREE.Color(l.tint));
    const aim = new THREE.Vector3(l.aim[0], 0, l.aim[1]);
    let light: THREE.Light;
    if (l.kind === 'point') {
      light = new THREE.PointLight(col, BASE.point * l.intensity, 0, 2);
      light.position.set(l.pos[0], l.height, l.pos[1]);
    } else if (l.kind === 'spot') {
      const sp = new THREE.SpotLight(col, BASE.spot * l.intensity, 0, (l.angle * Math.PI) / 180, l.softness ?? 0.35, 2);
      sp.position.set(l.pos[0], l.height, l.pos[1]);
      sp.target.position.copy(aim);
      userLights.add(sp.target);
      light = sp;
    } else {
      // Directional: the light sits far out along the line from the aim point through its marker, so shadows cover the room.
      const dir = new THREE.Vector3(l.pos[0] - l.aim[0], l.height, l.pos[1] - l.aim[1]).normalize();
      const dl = new THREE.DirectionalLight(col, BASE.directional * l.intensity);
      dl.position.copy(aim).addScaledVector(dir, 18);
      dl.target.position.copy(aim);
      dl.shadow.camera.left = -9; dl.shadow.camera.right = 9; dl.shadow.camera.top = 9; dl.shadow.camera.bottom = -9;
      dl.shadow.camera.near = 1; dl.shadow.camera.far = 40;
      userLights.add(dl.target);
      light = dl;
    }
    const caster = light as THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight;
    caster.castShadow = shadowsWanted();
    caster.shadow.mapSize.set(1024, 1024);
    caster.shadow.radius = 1 + (l.softness ?? 0.35) * 14; // blur of the shadow's edge
    caster.shadow.bias = -0.0004;
    caster.shadow.normalBias = 0.03;
    userLights.add(light);

    // Gizmo shown in the editing views: a marker at the light, a line to where it points, and an aim handle.
    const hex = col.getHex();
    const body = new THREE.Mesh(l.kind === 'directional' ? new THREE.OctahedronGeometry(0.17) : l.kind === 'spot' ? new THREE.ConeGeometry(0.13, 0.28, 14) : new THREE.SphereGeometry(0.13, 14, 10), gizmoMat(hex));
    body.position.set(l.pos[0], l.height, l.pos[1]);
    body.userData.pick = { type: 'light', id: l.id, part: 'body' };
    lightGizmos.add(body);
    lightBodies.set(l.id, body);
    if (l.kind !== 'point') {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([body.position.clone(), aim]);
      lightGizmos.add(new THREE.Line(lineGeo, new THREE.LineDashedMaterial({ color: hex, dashSize: 0.15, gapSize: 0.1 })).computeLineDistances() as unknown as THREE.Object3D);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16).rotateX(Math.PI / 2), gizmoMat(0xffffff));
      handle.position.set(aim.x, 0.03, aim.z);
      handle.userData.pick = { type: 'light', id: l.id, part: 'aim' };
      lightGizmos.add(handle);
      if (l.kind === 'spot') {
        const r = Math.max(0.1, l.height * Math.tan((l.angle * Math.PI) / 180));
        const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(aim.x + Math.cos((i / 40) * Math.PI * 2) * r, 0.02, aim.z + Math.sin((i / 40) * Math.PI * 2) * r))), new THREE.LineBasicMaterial({ color: hex }));
        lightGizmos.add(ring);
      }
    }
  }
  updateHighlight();
}

/** Run `fn` with the scene dressed for the camera's view (scene lights or the editing rig, floor, no editing aids). */
function withLookScene<T>(fn: () => T): T {
  const useLights = store.getState().project.lights.length > 0;
  const saved = {
    hemi: hemi.visible, sun: sun.visible, fill: fill.visible, user: userLights.visible, giz: lightGizmos.visible, floor: floorMesh.visible,
    marker: rigMarker.visible, grid: grid?.visible ?? true, handles: handles.group.visible, helper: helper?.visible ?? true,
    frames: frames.map((f) => [f.visible, f.scale.y, !!f.userData.cut] as const),
  };
  hemi.visible = sun.visible = !useLights; fill.visible = userLights.visible = useLights;
  setScanClip(false); applyScanView('solid');
  const unlight = useLights ? relightScan() : null;
  lightGizmos.visible = false; floorMesh.visible = true; rigMarker.visible = false; if (grid) grid.visible = false;
  handles.group.visible = false; if (helper) helper.visible = false;
  frames.forEach((f) => { f.visible = true; setCut(f, false); f.scale.y = 1; });
  try { return fn(); } finally {
    unlight?.();
    setScanClip(true);
    hemi.visible = saved.hemi; sun.visible = saved.sun; fill.visible = saved.fill; userLights.visible = saved.user; lightGizmos.visible = saved.giz; floorMesh.visible = saved.floor;
    rigMarker.visible = saved.marker; if (grid) grid.visible = saved.grid; handles.group.visible = saved.handles; if (helper) helper.visible = saved.helper;
    frames.forEach((f, i) => { f.visible = saved.frames[i][0]; f.scale.y = saved.frames[i][1]; setCut(f, saved.frames[i][2]); });
  }
}

/** Objects that must stay out of the depth pass: invisible picking meshes and the ground plane. */
function depthHidden(): THREE.Object3D[] {
  const out: THREE.Object3D[] = [ground];
  wallGroup.traverse((o) => { if ((o as THREE.Mesh).material === pickMat) out.push(o); });
  return out;
}

/** Final image of the camera view, to the screen (`out` null, viewport already set) or a render target. */
function renderLookView(c: THREE.PerspectiveCamera, w: number, h: number, out: THREE.WebGLRenderTarget | null, fullQuality = false) {
  const p = store.getState().project;
  const look = fullQuality ? { ...p.look, fast: false } : p.look;
  const want = fullQuality ? p.look.shadows : shadowsWanted();
  setShadows(want);
  withLookScene(() => lookPipeline.render(scene, c, w, h, { look, rig: p.camera }, out, depthHidden()));
  if (fullQuality) setShadows(shadowsWanted());
}

// Looks of the dressing: floor only the camera sees
const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 1 }));
floorMesh.position.y = -0.002;
floorMesh.receiveShadow = true;
floorMesh.visible = false;
scene.add(floorMesh);

// ---------- Camera mode: three views, frame lines, camera panel ----------
type View = 'camera' | 'top' | 'iso';
interface Rect { x: number; y: number; w: number; h: number }
let mainView: View = 'camera';
const viewZoom: Record<'top' | 'iso', number> = { top: 1, iso: 1 };
let isoYaw = 45;
let isoPitch = 35.264;
const viewPan: Record<'top' | 'iso', [number, number]> = { top: [0, 0], iso: [0, 0] };
let showThirds = true;
let guideAspect = '';

const rigMarker = new RigMarker();
rigMarker.visible = false;
scene.add(rigMarker);
const viewCam = new THREE.PerspectiveCamera();
const topCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const isoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
let viewRects: Partial<Record<View, Rect>> = {};
let cameraRect: Rect = { x: 0, y: 0, w: 1, h: 1 };

function layoutViews(): Record<View, Rect> {
  const W = canvas.clientWidth, H = canvas.clientHeight, pad = 6;
  const inset = 0;
  const avail = H;
  const side = Math.round(Math.min(380, W * 0.3));
  const small = (avail - pad * 3) / 2;
  const rects = {} as Record<View, Rect>;
  if (W < 700 && H > W) {
    const picture = (W - pad * 2) / aspectRatio(store.getState().project.camera.aspect);
    const big = Math.round(Math.min((avail - pad * 3) * 0.55, mainView === 'camera' ? picture + 48 : Infinity)), w = (W - pad * 3) / 2;
    rects[mainView] = { x: pad, y: pad, w: W - pad * 2, h: big };
    (['camera', 'top', 'iso'] as View[]).filter((v) => v !== mainView).forEach((v, i) => {
      rects[v] = { x: pad + i * (w + pad), y: big + pad * 2, w, h: avail - big - pad * 3 };
    });
    return rects;
  }
  rects[mainView] = { x: pad, y: inset + pad, w: W - side - pad * 3, h: avail - pad * 2 };
  (['camera', 'top', 'iso'] as View[]).filter((v) => v !== mainView).forEach((v, i) => {
    rects[v] = { x: W - side - pad, y: inset + pad + i * (small + pad), w: side, h: small };
  });
  return rects;
}

function sceneBounds() {
  const p = store.getState().project;
  const pts: Vec2[] = [p.camera.pos, [0, 0]];
  p.walls.forEach((w) => pts.push(w.a, w.b));
  p.figures.forEach((f) => pts.push(f.pos));
  p.props.forEach((x) => pts.push(x.pos));
  if (p.scan && scanGroup.visible) {
    scanGroup.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(scanGroup);
    if (!bb.isEmpty()) pts.push([bb.min.x, bb.min.z], [bb.max.x, bb.max.z]);
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.max(3, Math.hypot(x1 - x0, z1 - z0) / 2) };
}

function setupOrtho(c: THREE.OrthographicCamera, rect: Rect, zoom: number, b: ReturnType<typeof sceneBounds>) {
  const aspect = rect.w / rect.h;
  let halfW = b.r * 1.1, halfH = halfW / aspect;
  if (halfH < b.r * 1.1) { halfH = b.r * 1.1; halfW = halfH * aspect; }
  halfW /= zoom; halfH /= zoom;
  c.left = -halfW; c.right = halfW; c.top = halfH; c.bottom = -halfH;
  c.updateProjectionMatrix();
}

function setupViewCams(rects: Record<View, Rect>) {
  const b = sceneBounds();
  const tcx = b.cx + viewPan.top[0], tcz = b.cz + viewPan.top[1];
  setupOrtho(topCam, rects.top, viewZoom.top, b);
  topCam.position.set(tcx, 80, tcz);
  topCam.up.set(0, 0, -1);
  topCam.lookAt(tcx, 0, tcz);
  topCam.updateMatrixWorld(true);
  setupOrtho(isoCam, rects.iso, viewZoom.iso, b);
  const e = (isoPitch * Math.PI) / 180, y = (isoYaw * Math.PI) / 180;
  const icx = b.cx + viewPan.iso[0], icz = b.cz + viewPan.iso[1];
  isoCam.position.set(icx + Math.sin(y) * Math.cos(e) * 100, Math.sin(e) * 100, icz + Math.cos(y) * Math.cos(e) * 100);
  isoCam.up.set(0, 1, 0);
  isoCam.lookAt(icx, 0, icz);
  isoCam.updateMatrixWorld(true);
  applyRig(viewCam, store.getState().project.camera);
}

/** Largest rectangle of aspect `ratio` that fits in `r`, centred. */
function fitRect(r: Rect, ratio: number): Rect {
  let w = r.w, h = w / ratio;
  if (h > r.h) { h = r.h; w = h * ratio; }
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

function renderViewport(c: THREE.Camera, r: Rect) {
  const H = canvas.clientHeight;
  renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
  renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
  renderer.render(scene, c);
}

function renderMulti() {
  const rects = layoutViews();
  viewRects = rects;
  setupViewCams(rects);
  const H = canvas.clientHeight, W = canvas.clientWidth;
  renderer.setScissorTest(true);
  renderer.setViewport(0, 0, W, H);
  renderer.setScissor(0, 0, W, H);
  renderer.setClearColor(0x0e0f11);
  renderer.clear();
  const cr = fitRect(rects.camera, aspectRatio(store.getState().project.camera.aspect));
  cameraRect = cr;

  // Camera view: what the lens sees. Nothing hidden, no editing aids.
  frames.forEach((f) => { setCut(f, false); });
  {
    const pr = renderer.getPixelRatio();
    renderer.setViewport(cr.x, H - cr.y - cr.h, cr.w, cr.h);
    renderer.setScissor(cr.x, H - cr.y - cr.h, cr.w, cr.h);
    renderLookView(viewCam, Math.round(cr.w * pr), Math.round(cr.h * pr), null);
  }

  // Top-down: walls flattened so they never block the floor plan.
  rigMarker.visible = true;
  frames.forEach((f) => { setCut(f, false); f.scale.y = 0.04; });
  applyScanView('top');
  renderViewport(topCam, rects.top);

  // Isometric: cut away the walls facing the view.
  frames.forEach((f) => { f.scale.y = 1; });
  const dir = isoCam.position.clone().sub(new THREE.Vector3(sceneBounds().cx, 0, sceneBounds().cz));
  const on = store.getState().cutaway && frames.length >= 3;
  frames.forEach((f) => { setCut(f, on && f.userData.normal.dot(dir) > 0); });
  applyScanView('iso', undefined, dir);
  renderViewport(isoCam, rects.iso);
  frames.forEach((f) => { setCut(f, false); });
}

// DOM overlays: panel labels, frame lines
const panelLayer = el('div'); panelLayer.id = 'panels';
const frameBox = el('div'); frameBox.id = 'frame';
const guideBox = el('div'); guideBox.id = 'guide';
const frameInfo = el('div'); frameInfo.id = 'frame-info';
frameBox.append(guideBox, frameInfo);
document.body.append(panelLayer, frameBox);
const panelLabels: Record<View, HTMLElement> = { camera: el('div'), top: el('div'), iso: el('div') };
for (const v of ['camera', 'top', 'iso'] as View[]) {
  const d = panelLabels[v];
  d.className = 'panel-label';
  d.append(el('span', { camera: 'Camera', top: 'Top-down', iso: 'Isometric' }[v]));
  const b = el('button', '⤢');
  b.title = 'Show in the large panel';
  b.addEventListener('click', () => { mainView = v; });
  d.append(b);
  panelLayer.append(d);
}

function layoutDom() {
  const on = store.getState().mode === 'camera';
  panelLayer.style.display = frameBox.style.display = on ? '' : 'none';
  if (!on) return;
  const { top, left } = canvas.getBoundingClientRect();
  for (const v of ['camera', 'top', 'iso'] as View[]) {
    const r = viewRects[v]; if (!r) continue;
    const d = panelLabels[v];
    d.style.left = `${left + r.x + 6}px`; d.style.top = `${top + r.y + 6}px`;
    d.classList.toggle('main', v === mainView);
  }
  const c = cameraRect, rig = store.getState().project.camera;
  Object.assign(frameBox.style, { left: `${left + c.x}px`, top: `${top + c.y}px`, width: `${c.w}px`, height: `${c.h}px` });
  frameBox.classList.toggle('thirds', showThirds);
  if (guideAspect) {
    const g = fitRect({ x: 0, y: 0, w: c.w, h: c.h }, aspectRatio(guideAspect));
    Object.assign(guideBox.style, { display: 'block', left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
  } else guideBox.style.display = 'none';
  const sensor = sensorById(rig.sensor);
  const fov = fieldOfView(rig.focal, sensor.width, aspectRatio(rig.aspect));
  frameInfo.textContent = `${rig.focal} mm · ${sensor.short} · ${rig.aspect} · ${fov.h.toFixed(1)}° × ${fov.v.toFixed(1)}° · ${fmtFt(rig.height)}` + (store.getState().project.look.fast ? ' · FAST PREVIEW' : '');
}

// Pointer: drag the camera or its aim handle in the top-down view; wheel zooms top/iso.
let camDrag: { kind: 'move' | 'aim'; before: Project } | null = null;
function viewAt(e: { clientX: number; clientY: number }): View | null {
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  for (const v of ['top', 'iso', 'camera'] as View[]) {
    const q = viewRects[v];
    if (q && x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) return v;
  }
  return null;
}
function topPoint(e: PointerEvent): Vec2 | null {
  const r = canvas.getBoundingClientRect(), q = viewRects.top;
  if (!q) return null;
  const nx = ((e.clientX - r.left - q.x) / q.w) * 2 - 1, ny = -(((e.clientY - r.top - q.y) / q.h) * 2 - 1);
  ray.setFromCamera(new THREE.Vector2(nx, ny), topCam);
  const hit = ray.intersectObject(ground)[0];
  return hit ? [hit.point.x, hit.point.z] : null;
}
/** Click a subject in the camera view to focus on it. */
function pickFocus(e: PointerEvent) {
  const r = canvas.getBoundingClientRect(), c = cameraRect;
  const nx = ((e.clientX - r.left - c.x) / c.w) * 2 - 1, ny = -(((e.clientY - r.top - c.y) / c.h) * 2 - 1);
  ray.setFromCamera(new THREE.Vector2(nx, ny), viewCam);
  const hit = ray.intersectObjects([figGroup, propGroup], true)[0];
  if (!hit) return;
  const depth = hit.point.clone().sub(viewCam.position).dot(viewCam.getWorldDirection(new THREE.Vector3()));
  store.getState().commit((pr) => ({ ...pr, look: { ...pr.look, focus: Math.max(0.3, Math.round(depth * 100) / 100) } }));
}
/** Drag inside the top-down or isometric panel: orbit (iso) or pan; shift pans either. */
let navDrag: { view: 'top' | 'iso'; x: number; y: number; pan: boolean } | null = null;
function navMove(e: PointerEvent) {
  if (!navDrag) return;
  const dx = e.clientX - navDrag.x, dy = e.clientY - navDrag.y;
  navDrag.x = e.clientX; navDrag.y = e.clientY;
  const v = navDrag.view, q = viewRects[v];
  if (v === 'iso' && !navDrag.pan) {
    isoYaw -= dx * 0.4;
    isoPitch = Math.max(8, Math.min(88, isoPitch + dy * 0.3));
    return;
  }
  if (!q) return;
  const cam2 = v === 'top' ? topCam : isoCam;
  const wpp = (cam2.top - cam2.bottom) / q.h;
  const right = new THREE.Vector3().setFromMatrixColumn(cam2.matrixWorld, 0);
  const fwd = new THREE.Vector3(); cam2.getWorldDirection(fwd); fwd.y = 0;
  if (v === 'top') { viewPan.top[0] -= dx * wpp; viewPan.top[1] -= dy * wpp; return; }
  if (fwd.lengthSq() > 1e-6) fwd.normalize();
  const k = wpp / Math.max(0.2, Math.sin((isoPitch * Math.PI) / 180));
  viewPan.iso[0] += -right.x * dx * wpp + fwd.x * dy * k;
  viewPan.iso[1] += -right.z * dx * wpp + fwd.z * dy * k;
}
window.addEventListener('pointerup', () => { navDrag = null; });
canvas.addEventListener('dblclick', (e) => {
  if (store.getState().mode !== 'camera') return;
  const v = viewAt(e);
  if (v === 'top') { viewPan.top = [0, 0]; viewZoom.top = 1; }
  if (v === 'iso') { viewPan.iso = [0, 0]; viewZoom.iso = 1; isoYaw = 45; isoPitch = 35.264; }
});
function cameraDown(e: PointerEvent) {
  if (e.button === 2) { // right-drag pans the plan and iso views
    const rv = viewAt(e);
    if (rv === 'top' || rv === 'iso') navDrag = { view: rv, x: e.clientX, y: e.clientY, pan: true };
    return;
  }
  if (e.button !== 0) return;
  const v = viewAt(e);
  if (v === 'camera') return pickFocus(e);
  if (v === 'iso') { navDrag = { view: 'iso', x: e.clientX, y: e.clientY, pan: e.shiftKey }; return; }
  if (v !== 'top') return;
  if (e.shiftKey) { navDrag = { view: 'top', x: e.clientX, y: e.clientY, pan: true }; return; }
  const p = topPoint(e), q = viewRects.top;
  if (!p || !q) return;
  const rig = store.getState().project.camera;
  const worldPerPx = (topCam.top - topCam.bottom) / q.h;
  const d = panDirection(rig.pan);
  const aim: Vec2 = [rig.pos[0] + d[0] * RigMarker.CONE * Math.cos((rig.tilt * Math.PI) / 180), rig.pos[1] + d[1] * RigMarker.CONE * Math.cos((rig.tilt * Math.PI) / 180)];
  const reach = e.pointerType === 'touch' ? 28 : 16; // a fingertip is less exact than a cursor
  const near = (a: Vec2) => Math.hypot(a[0] - p[0], a[1] - p[1]) / worldPerPx < reach;
  // Lights first: their aim ring, then their marker.
  for (const l of store.getState().project.lights) {
    if (l.kind !== 'point' && near(l.aim)) { store.getState().select({ type: 'light', id: l.id }); lightDrag = { id: l.id, part: 'aim', before: store.getState().project }; return; }
    if (near(l.pos)) { store.getState().select({ type: 'light', id: l.id }); lightDrag = { id: l.id, part: 'body', before: store.getState().project }; return; }
  }
  const kind = near(aim) ? 'aim' : near(rig.pos) ? 'move' : null;
  if (kind) { store.getState().select(null); camDrag = { kind, before: store.getState().project }; }
  else navDrag = { view: 'top', x: e.clientX, y: e.clientY, pan: true }; // empty space: pan the plan view
}
function cameraMove(e: PointerEvent) {
  if (navDrag) return navMove(e);
  if (!camDrag) return;
  const p = topPoint(e);
  if (!p) return;
  const s = store.getState();
  if (camDrag.kind === 'move') {
    const st = s.project.gridStep / 2;
    const pos: Vec2 = s.snapOn ? [snapToGrid(p[0], st), snapToGrid(p[1], st)] : p;
    s.preview((pr) => ({ ...pr, camera: { ...pr.camera, pos } }));
  } else {
    const from = s.project.camera.pos;
    if (Math.hypot(p[0] - from[0], p[1] - from[1]) < 0.05) return;
    const pan = panToward(from, p);
    s.preview((pr) => ({ ...pr, camera: { ...pr.camera, pan: Math.round(pan) } }));
  }
}
window.addEventListener('pointerup', () => {
  if (!camDrag) return;
  store.getState().commitFrom(camDrag.before);
  camDrag = null;
});
canvas.addEventListener('wheel', (e) => {
  if (store.getState().mode !== 'camera') return;
  const v = viewAt(e);
  if (v === 'top' || v === 'iso') {
    e.preventDefault();
    viewZoom[v] = Math.max(0.3, Math.min(6, viewZoom[v] * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  }
}, { passive: false });

// ---------- Touch ----------
/** Is a tool waiting to create something where you next press? */
function placing(): boolean {
  const s = store.getState();
  return (s.mode === 'build' && s.tool !== 'select') || (s.mode === 'cast' && !!castAdd);
}
/** A second finger arrived: put back whatever the first one was dragging. */
function abortDrag() {
  const s = store.getState();
  navDrag = null;
  if (camDrag) { const b = camDrag.before; camDrag = null; s.preview(() => b); }
  if (lightDrag) { const b = lightDrag.before; lightDrag = null; s.preview(() => b); }
  if (drag) {
    const p = s.project.props.find((x) => x.id === drag!.id);
    if (p) { drag.obj.position.set(p.pos[0], p.y ?? drag.obj.position.y, p.pos[1]); drag.obj.rotation.y = p.rot; }
    drag = null;
  }
  if (figDrag) { const d = figDrag.view.data; figDrag.view.position.set(d.pos[0], d.y ?? 0, d.pos[1]); figDrag = null; }
  if (handles.dragging) { const v = handles.attached!; handles.endDrag(); v.apply(v.data); }
}
/** Two fingers in Camera mode: pinch the plan or corner view to zoom and slide it; pinch the picture to change lens. */
let lensPinch: { before: Project; focal: number } | null = null;
function pinch(x: number, y: number, ratio: number, dx: number, dy: number) {
  if (store.getState().mode !== 'camera') return; // Build and Cast: the orbit controls handle two fingers
  const v = viewAt({ clientX: x, clientY: y });
  if (v === 'top' || v === 'iso') {
    viewZoom[v] = Math.max(0.3, Math.min(6, viewZoom[v] * ratio));
    navDrag = { view: v, x: x - dx, y: y - dy, pan: true };
    navMove({ clientX: x, clientY: y } as PointerEvent);
    navDrag = null;
  } else if (v === 'camera') {
    lensPinch ??= { before: store.getState().project, focal: store.getState().project.camera.focal };
    lensPinch.focal = Math.max(10, Math.min(300, lensPinch.focal * ratio));
    const focal = Math.round(lensPinch.focal);
    store.getState().preview((pr) => ({ ...pr, camera: { ...pr.camera, focal } }));
  }
}
function pinchEnd() {
  if (lensPinch) { store.getState().commitFrom(lensPinch.before); lensPinch = null; }
}
bindPointer(canvas, {
  waits: (e) => placing() || (store.getState().mode === 'camera' && viewAt(e) === 'camera'),
  move: hover,
  press,
  abort: abortDrag,
  pinch,
  pinchEnd,
});

// On-screen stand-ins for Esc, R and Delete, and the slide-up options panel on phones.
const touchBar = el('div'); touchBar.id = 'touch-bar';
const touchButton = (label: string, run: () => void, cls = '') => {
  const b = el('button', label, { className: cls });
  b.addEventListener('click', run);
  touchBar.append(b);
  return b;
};
const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
const doneBtn = touchButton('Done', () => { stopDrawing(); setCastAdd(null); if (store.getState().mode === 'build') store.getState().setTool('select'); });
const turnBtn = touchButton('Rotate', () => key('r'));
const binBtn = touchButton('Delete', () => deleteSelected());
const sheetBtn = touchButton('Options', () => document.body.classList.toggle('sheet'), 'sheet-toggle');
document.body.append(touchBar);
function syncTouchBar() {
  const s = store.getState(), sel = s.selection, editing = s.mode !== 'camera';
  doneBtn.hidden = !(editing && placing());
  turnBtn.hidden = !(editing && ((sel && (sel.type === 'prop' || sel.type === 'figure')) || (s.mode === 'build' && s.tool === 'prop')));
  binBtn.hidden = !(editing && sel);
  const open = document.body.classList.contains('sheet');
  if (sheetBtn.textContent !== (open ? 'Close' : 'Options')) sheetBtn.textContent = open ? 'Close' : 'Options';
}

// The narrow top bar keeps the less frequent buttons in a menu.
const moreBtn = document.getElementById('more')!;
moreBtn.addEventListener('click', () => moreBtn.setAttribute('aria-expanded', String(document.body.classList.toggle('menu-open'))));
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest('#more, #ui-mode')) return;
  document.body.classList.remove('menu-open');
  moreBtn.setAttribute('aria-expanded', 'false');
});

// Hints are written for a mouse; say them in touch words.
const inTouchWords = () => {
  if (!document.body.classList.contains('touch')) return;
  const t = status.textContent ?? '';
  const n = t.replace(/ · right-drag pans( · wheel zooms)?/g, ' · two fingers zoom and pan').replace(/Esc or Select when done|Esc to finish|Esc cancels/g, 'press Done to finish')
    .replace(/ · R turns/g, '').replace(/Hover a wall and click/g, 'Tap a wall').replace(/hover a wall and click/g, 'tap a wall').replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap');
  if (n !== t) status.textContent = n;
};
new MutationObserver(inTouchWords).observe(status, { childList: true, characterData: true, subtree: true });
watchLayout(inTouchWords);

// Camera control panel
const camPanel = el('div'); camPanel.id = 'cam-panel';
const camHead = el('div', '▾ Camera settings'); camHead.className = 'head';
camHead.addEventListener('click', () => { camPanel.classList.toggle('collapsed'); camHead.textContent = (camPanel.classList.contains('collapsed') ? '▸' : '▾') + ' Camera settings'; });
camPanel.append(camHead);
document.getElementById('side')!.append(camPanel);
const camSync: (() => void)[] = [];
let camBefore: Project | null = null;
const setRig = (patch: Partial<CameraRig>, preview = false) => {
  const fn = (pr: Project): Project => ({ ...pr, camera: { ...pr.camera, ...patch } });
  if (preview) { if (!camBefore) camBefore = store.getState().project; store.getState().preview(fn); } else store.getState().commit(fn);
};
function camSlider(label: string, min: number, max: number, step: number, key: 'height' | 'pan' | 'tilt' | 'roll' | 'focal', unit: string) {
  const row = el('label', label + ' ');
  const feet = key === 'height'; // lengths are typed in feet and stored in metres
  const show = (v: number) => (feet ? ftValue(v) : v), read = (v: number) => (feet ? fromFt(v) : v);
  const r = el('input', '', { type: 'range', min: String(min), max: String(max), step: String(step) });
  const out = el('input', '', { type: 'number', min: String(min), max: String(max), step: String(step) });
  const u = el('span', unit);
  r.addEventListener('input', () => { out.value = r.value; setRig({ [key]: read(Number(r.value)) }, true); });
  r.addEventListener('change', () => { if (camBefore) { store.getState().commitFrom(camBefore); camBefore = null; } });
  out.addEventListener('change', () => { const n = Math.max(min, Math.min(max, Number(out.value))); if (!Number.isNaN(n)) setRig({ [key]: read(n) }); });
  row.append(r, out, u);
  camPanel.append(row);
  camSync.push(() => { const v = String(show(store.getState().project.camera[key])); r.value = v; if (document.activeElement !== out) out.value = v; });
}
camSlider('Focal', 10, 300, 1, 'focal', 'mm');
for (const [i, label] of [[0, 'X'], [1, 'Z']] as const) {
  const row = el('label', label + ' ');
  const r = el('input', '', { type: 'range', min: '-50', max: '50', step: '0.1', ariaLabel: `Camera ${label} position` });
  const out = el('input', '', { type: 'number', step: '0.25' });
  const move = (feet: number, live: boolean) => { const pos: Vec2 = [...store.getState().project.camera.pos]; pos[i] = fromFt(feet); setRig({ pos }, live); };
  r.addEventListener('input', () => { out.value = r.value; move(Number(r.value), true); });
  r.addEventListener('change', () => { if (camBefore) { store.getState().commitFrom(camBefore); camBefore = null; } });
  out.addEventListener('change', () => { const n = Number(out.value); if (out.value !== '' && Number.isFinite(n)) move(n, false); });
  row.append(r, out, el('span', 'ft'));
  camPanel.append(row);
  camSync.push(() => { const v = String(Math.round(ftValue(store.getState().project.camera.pos[i]) * 100) / 100); r.value = v; if (document.activeElement !== out) out.value = v; });
}
const primes = el('div'); primes.className = 'primes';
let primesFor = '';
const drawPrimes = () => {
  const sensor = sensorById(store.getState().project.camera.sensor);
  if (primesFor === sensor.id) return;
  primesFor = sensor.id;
  primes.replaceChildren();
  const list = sensor.lenses ?? PRIMES.map((mm) => ({ mm, label: String(mm) }));
  for (const l of list) { const b = el('button', l.label); b.addEventListener('click', () => setRig({ focal: l.mm })); primes.append(b); }
  if (sensor.equivalent) primes.append(el('span', '35 mm-equivalent focal length'));
};
camSync.push(drawPrimes);
camPanel.append(primes);
const selectRow = (label: string, options: [string, string][], get: () => string, on: (v: string) => void) => {
  const row = el('label', label + ' ');
  const s = el('select');
  options.forEach(([v, t]) => s.append(el('option', t, { value: v })));
  s.addEventListener('change', () => on(s.value));
  row.append(s);
  camPanel.append(row);
  camSync.push(() => { s.value = get(); });
};
selectRow('Sensor', SENSORS.map((x) => [x.id, x.label]), () => store.getState().project.camera.sensor, (v) => setRig({ sensor: v }));
selectRow('Aspect', ASPECTS.map((x) => [x.id, x.label]), () => store.getState().project.camera.aspect, (v) => setRig({ aspect: v }));
selectRow('Guide', [['', 'None'], ...ASPECTS.map((x) => [x.id, x.label] as [string, string])], () => guideAspect, (v) => { guideAspect = v; });
adv(camPanel.lastElementChild!);
const thirdsRow = el('label', 'Thirds '); const thirdsBox = el('input', '', { type: 'checkbox', checked: true });
thirdsBox.addEventListener('change', () => { showThirds = thirdsBox.checked; });
thirdsRow.append(thirdsBox); camPanel.append(thirdsRow);
camSlider('Height', 0.5, 20, 0.25, 'height', 'ft');
camSlider('Pan', 0, 360, 1, 'pan', '°');
camSlider('Tilt', -90, 90, 1, 'tilt', '°');
camSlider('Roll', -45, 45, 1, 'roll', '°');
adv(camPanel.lastElementChild!);
const fovOut = el('div'); fovOut.className = 'fov';
camPanel.append(fovOut);
camSync.push(() => {
  const rig = store.getState().project.camera, sensor = sensorById(rig.sensor);
  const fov = fieldOfView(rig.focal, sensor.width, aspectRatio(rig.aspect));
  const fr = frameSize(sensor.width, aspectRatio(rig.aspect));
  fovOut.textContent = `FOV  horizontal ${fov.h.toFixed(1)}°  ·  vertical ${fov.v.toFixed(1)}°  ·  frame ${fr.w.toFixed(1)} × ${fr.h.toFixed(1)} mm`;
});

// ----- Look: exposure, filters, depth of field, shadows, lights -----
const setLook = (patch: Partial<Look>) => store.getState().commit((pr) => ({ ...pr, look: { ...pr.look, ...patch } }));
const lookStart = camPanel.children.length; // everything from here down (look, lights) is advanced
camPanel.append(el('div', 'Look (visual approximation, not a light meter)', { className: 'sec' }));
const lookSelect = (label: string, opts: [string, string][], get: () => string, on: (v: string) => void) => selectRow(label, opts, get, on);
lookSelect('Aperture', APERTURES.map((a) => [String(a), `f/${a}`]), () => String(lookOf().aperture), (v) => setLook({ aperture: Number(v) }));
lookSelect('Shutter', SHUTTERS.map((a) => [String(a), `1/${a} s`]), () => String(lookOf().shutter), (v) => setLook({ shutter: Number(v) }));
lookSelect('ISO', ISOS.map((a) => [String(a), String(a)]), () => String(lookOf().iso), (v) => setLook({ iso: Number(v) }));
lookSelect('ND filter', [0, 1, 2, 3, 4, 5, 6].map((n) => [String(n), n ? `${n} stop${n > 1 ? 's' : ''}` : 'None']), () => String(lookOf().nd), (v) => setLook({ nd: Number(v) }));
lookSelect('Colour filter', [['none', 'None'], ['warm', 'Warming'], ['cool', 'Cooling']], () => lookOf().filter, (v) => setLook({ filter: v as Look['filter'] }));
const checkRow = (label: string, get: () => boolean, on: (v: boolean) => void) => {
  const row = el('label', label + ' ');
  const c = el('input', '', { type: 'checkbox' });
  c.addEventListener('change', () => on(c.checked));
  row.append(c); camPanel.append(row);
  camSync.push(() => { c.checked = get(); });
};
checkRow('Black & white preview', () => lookOf().bw, (v) => setLook({ bw: v }));
checkRow('Depth of field', () => lookOf().dof, (v) => setLook({ dof: v }));
{
  const row = el('label', 'Focus ');
  const r = el('input', '', { type: 'range', min: '0.3', max: '30', step: '0.1' });
  const out = el('span');
  r.addEventListener('input', () => { out.textContent = fmtFt(Number(r.value)); if (!camBefore) camBefore = store.getState().project; store.getState().preview((pr) => ({ ...pr, look: { ...pr.look, focus: Number(r.value) } })); });
  r.addEventListener('change', () => { if (camBefore) { store.getState().commitFrom(camBefore); camBefore = null; } });
  row.append(r, out); camPanel.append(row);
  camSync.push(() => { r.value = String(lookOf().focus); out.textContent = `${fmtFt(lookOf().focus)} · click a subject in the camera view`; });
}
checkRow('Shadows', () => lookOf().shadows, (v) => setLook({ shadows: v }));
checkRow('Fast preview (no shadows / blur)', () => lookOf().fast, (v) => setLook({ fast: v }));
const exposureOut = el('div'); exposureOut.className = 'fov';
camPanel.append(exposureOut);
camSync.push(() => {
  const st = stopsFromReference(lookOf());
  exposureOut.textContent = `Exposure ${st >= 0 ? '+' : ''}${st.toFixed(1)} stops (×${exposureGain(lookOf()).toFixed(2)}) vs f/4, 1/50, ISO 800`;
});
camPanel.append(el('div', 'Lights', { className: 'sec' }));
const camShape = el('div', '', { className: 'light-host' });
shapeSliders(camShape, () => 'spot', nextLight, (patch) => Object.assign(nextLight, patch));
camPanel.append(el('small', 'For the next light you add (width applies to aimed lights):'), camShape);
const addRow = el('div'); addRow.className = 'primes';
for (const [k, t] of [['point', '+ All directions'], ['spot', '+ Aimed'], ['directional', '+ Sun / window']] as [LightKind, string][]) {
  const b = el('button', t);
  b.addEventListener('click', () => {
    const rig = store.getState().project.camera, d = panDirection(rig.pan);
    const l = newLight(k, [Math.round((rig.pos[0] + d[0] * 2.5) * 2) / 2, Math.round((rig.pos[1] + d[1] * 2.5) * 2) / 2]);
    store.getState().commit((pr) => ({ ...pr, lights: [...pr.lights, l] }));
    store.getState().select({ type: 'light', id: l.id });
  });
  addRow.append(b);
}
camPanel.append(addRow);
const lightHost = el('div'); lightHost.className = 'light-host';
camPanel.append(lightHost);
let lightHostFor = '';
camSync.push(() => {
  const s = store.getState(), sel = s.selection;
  const l = sel?.type === 'light' ? s.project.lights.find((x) => x.id === sel.id) : undefined;
  const sig = l ? JSON.stringify(l) : s.project.lights.length ? 'none' : 'empty';
  if (sig === lightHostFor) return;
  lightHostFor = sig;
  lightHost.replaceChildren();
  if (l) buildLightControls(lightHost, l);
  else lightHost.append(el('span', s.project.lights.length ? 'Click a light in the top-down view to edit it, or drag it to move it (white ring = where it points).' : 'No lights yet: the camera view uses the neutral editing light. Add one above.'));
});

[...camPanel.children].slice(lookStart).forEach((c) => adv(c));

function syncCamPanel() {
  const on = store.getState().mode === 'camera';
  camPanel.style.display = on ? 'block' : 'none';
  if (on) camSync.forEach((f) => f());
}

// ---------- Shots: offscreen render, shot strip, export ----------
let activeShot: string | null = null;
type Details = 'image' | 'text' | 'both' | 'none';
const exportOpts = { frameLines: true, details: 'image' as Details, info: new Set<InfoKey>(DEFAULT_INFO), longEdge: 1920 };
const INFO_KEY = 'previs.shotinfo';
try {
  const saved = JSON.parse(localStorage.getItem(INFO_KEY) ?? 'null');
  if (saved) { exportOpts.details = saved.details; exportOpts.info = new Set(saved.info); }
} catch { /* first run, or private mode */ }
const rememberDetails = () => { try { localStorage.setItem(INFO_KEY, JSON.stringify({ details: exportOpts.details, info: [...exportOpts.info] })); } catch { /* ignore */ } };
let infoDialog: HTMLDialogElement | null = null;
/** Which facts go with an exported shot. */
function chooseDetails() {
  if (!infoDialog) {
    const dialog = el('dialog', '', { id: 'shot-info' });
    dialog.append(el('h2', 'Details to include'), el('p', 'These go on the image, in the text file, or both.'));
    for (const [key, label] of SHOT_INFO) {
      const row = el('label', '');
      const box = el('input', '', { type: 'checkbox', checked: exportOpts.info.has(key) });
      box.addEventListener('change', () => { if (box.checked) exportOpts.info.add(key); else exportOpts.info.delete(key); rememberDetails(); });
      row.append(box, el('span', label));
      dialog.append(row);
    }
    const done = el('button', 'Done', { className: 'primary' });
    done.onclick = () => dialog.close();
    dialog.append(done);
    document.body.append(dialog);
    infoDialog = dialog;
  }
  infoDialog!.showModal();
}

/** Draw the frame guides and caption over a rendered shot. */
function decorate(ctx: CanvasRenderingContext2D, W: number, H: number, caption: string | null) {
  const lw = Math.max(1, Math.round(W / 1200));
  ctx.lineWidth = lw;
  if (exportOpts.frameLines) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.strokeRect(lw / 2, lw / 2, W - lw, H - lw);
    if (showThirds) {
      ctx.beginPath();
      for (const t of [1 / 3, 2 / 3]) { ctx.moveTo(W * t, 0); ctx.lineTo(W * t, H); ctx.moveTo(0, H * t); ctx.lineTo(W, H * t); }
      ctx.stroke();
    }
    if (guideAspect) {
      const g = fitRect({ x: 0, y: 0, w: W, h: H }, aspectRatio(guideAspect));
      ctx.strokeStyle = 'rgba(255,200,61,0.9)';
      ctx.setLineDash([lw * 8, lw * 6]);
      ctx.strokeRect(g.x, g.y, g.w, g.h);
      ctx.setLineDash([]);
    }
  }
  if (caption) {
    // a dark strip along the bottom, with as many lines as the facts need
    const size = Math.max(12, Math.round(Math.min(W, H * 1.8) * 0.017)), pad = Math.round(size * 0.8), gap = '   ·   ';
    ctx.font = `${size}px system-ui, sans-serif`;
    const lines: string[] = [];
    for (const part of caption.split('\n')) {
      const last = lines[lines.length - 1];
      if (last !== undefined && ctx.measureText(last + gap + part).width <= W - pad * 2) lines[lines.length - 1] = last + gap + part;
      else lines.push(part);
    }
    const lineH = Math.round(size * 1.45), top = H - lines.length * lineH - pad;
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(0, top, W, H - top);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, pad, top + pad / 2 + lineH * (i + 0.5), W - pad * 2));
  }
}

/** Render the scene through `rig` (with `figs` posed) to a canvas. Synchronous: nothing else renders meanwhile. */
function renderShotCanvas(rig: CameraRig, figs: Figure[], longEdge: number, caption: string | null, lines: boolean): HTMLCanvasElement {
  const s = store.getState();
  const orig = s.project.figures;
  const swap = figs !== orig;
  if (swap) s.preview((pr) => ({ ...pr, figures: figs }));
  const ratio = aspectRatio(rig.aspect);
  const W = ratio >= 1 ? longEdge : Math.round(longEdge * ratio);
  const H = ratio >= 1 ? Math.round(longEdge / ratio) : longEdge;
  const c = new THREE.PerspectiveCamera();
  applyRig(c, rig);
  const rt = new THREE.WebGLRenderTarget(W, H);
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  renderLookView(c, W, H, rt, true);
  const px = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  renderer.setRenderTarget(null);
  rt.dispose();
  if (swap) s.preview((pr) => ({ ...pr, figures: orig }));

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); // GL rows run bottom-up
  ctx.putImageData(img, 0, 0);
  if (lines || caption) decorate(ctx, W, H, caption);
  return out;
}

const blobOf = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));
function download(name: string, blob: Blob) {
  const a = el('a', '', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function captureShot(): Shot {
  const pr = store.getState().project;
  const thumb = renderShotCanvas(pr.camera, pr.figures, 320, null, false).toDataURL('image/jpeg', 0.8);
  return { id: crypto.randomUUID(), name: `Shot ${pr.shots.length + 1}`, note: '', camera: { ...pr.camera, pos: [...pr.camera.pos] as Vec2 }, figures: pr.figures.map((f) => ({ ...f })), thumb };
}
function saveShot() {
  const shot = captureShot();
  activeShot = shot.id;
  store.getState().commit((pr) => ({ ...pr, shots: [...pr.shots, shot] }));
}
function recallShot(id: string) {
  const shot = store.getState().project.shots.find((x) => x.id === id);
  if (!shot) return;
  activeShot = id;
  store.getState().commit((pr) => ({ ...pr, camera: { ...shot.camera, pos: [...shot.camera.pos] as Vec2 }, figures: shot.figures.map((f) => ({ ...f })) }));
}
const editShots = (fn: (shots: Shot[]) => Shot[]) => store.getState().commit((pr) => ({ ...pr, shots: fn(pr.shots) }));
const patchShot = (id: string, patch: Partial<Shot>) => editShots((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));

async function exportShots(which: 'one' | 'all') {
  const shots = store.getState().project.shots;
  const list = which === 'one' ? shots.filter((x) => x.id === activeShot) : shots;
  if (!list.length) return;
  const files: { name: string; data: Uint8Array }[] = [];
  for (const shot of list) {
    const i = shots.indexOf(shot);
    const facts = exportOpts.details === 'none' ? [] : shotFacts(shot, i, snapWalls(), lookOf(), exportOpts.info);
    const onImage = facts.length && exportOpts.details !== 'text' ? facts.map((f) => (f.key === 'shot' ? `Shot ${f.value}` : `${f.label}: ${f.value}`)).join('\n') : null;
    const c = renderShotCanvas(shot.camera, shot.figures, exportOpts.longEdge, onImage, exportOpts.frameLines);
    const blob = await blobOf(c);
    const name = shotFileName(shot, i);
    files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
    if (facts.length && exportOpts.details !== 'image') {
      files.push({ name: name.replace(/\.png$/, '.txt'), data: new TextEncoder().encode(facts.map((f) => `${f.label}: ${f.value}`).join('\r\n') + '\r\n') });
    }
  }
  if (files.length === 1) download(files[0].name, new Blob([files[0].data as BlobPart], { type: 'image/png' }));
  else download('hillboards-shots.zip', new Blob([zipStore(files) as BlobPart], { type: 'application/zip' }));
}

const strip = el('div'); strip.id = 'shot-strip';
document.body.append(strip);
let stripFor: unknown = null;
function syncStrip() {
  const s = store.getState();
  strip.style.display = s.mode === 'camera' ? 'flex' : 'none';
  document.body.dataset.mode = s.mode;
  if (s.mode !== 'camera') return;
  const key = [s.project.shots, activeShot];
  if (stripFor && (stripFor as unknown[])[0] === key[0] && (stripFor as unknown[])[1] === key[1]) return;
  stripFor = key;
  strip.replaceChildren();
  const shots = s.project.shots;
  const add = el('button', '+ Save shot'); add.className = 'save-shot';
  add.addEventListener('click', saveShot);
  strip.append(add);
  const list = el('div'); list.className = 'shot-list';
  shots.forEach((shot, i) => {
    const card = el('div'); card.className = 'shot-card' + (shot.id === activeShot ? ' active' : '');
    const img = el('img', '', { src: shot.thumb, alt: shot.name, draggable: false });
    card.append(img, el('div', `${shotNumber(i)} ${shot.name}`));
    card.addEventListener('click', () => recallShot(shot.id));
    list.append(card);
  });
  if (!shots.length) list.append(el('span', 'No shots yet: frame the view, then press Save shot.'));
  strip.append(list);

  const idx = shots.findIndex((x) => x.id === activeShot);
  const shot = shots[idx];
  const side = el('div'); side.className = 'shot-detail';
  if (shot) {
    const name = el('input', '', { type: 'text', value: shot.name, placeholder: 'Shot name' });
    name.addEventListener('change', () => patchShot(shot.id, { name: name.value }));
    const note = el('textarea', '', { value: shot.note, placeholder: 'Note (action, dialogue, mood…)', rows: 2 });
    note.addEventListener('change', () => patchShot(shot.id, { note: note.value }));
    const row = el('div');
    const btn = (label: string, title: string, fn: () => void) => { const b = el('button', label, { title }); b.addEventListener('click', fn); row.append(b); };
    btn('◀', 'Move earlier', () => editShots((l) => moveItem(l, idx, idx - 1)));
    btn('▶', 'Move later', () => editShots((l) => moveItem(l, idx, idx + 1)));
    btn('Update', 'Overwrite this shot with the current camera and figures', () => {
      const fresh = captureShot();
      patchShot(shot.id, { camera: fresh.camera, figures: fresh.figures, thumb: fresh.thumb });
    });
    btn('Duplicate', 'Copy this shot', () => { const id = crypto.randomUUID(); activeShot = id; editShots((l) => duplicateShot(l, shot.id, id)); });
    btn('Delete', 'Delete this shot', () => { activeShot = null; editShots((l) => l.filter((x) => x.id !== shot.id)); });
    side.append(name, note, row);
  }
  strip.append(side);

  const exp = el('div'); exp.className = 'shot-export';
  const chk = (label: string, key: 'frameLines') => {
    const l = el('label', label + ' '); const c = el('input', '', { type: 'checkbox', checked: exportOpts[key] });
    c.addEventListener('change', () => { exportOpts[key] = c.checked; });
    l.append(c); return l;
  };
  const res = el('select');
  for (const n of [1280, 1920, 3840]) res.append(el('option', `${n} px`, { value: String(n), selected: n === exportOpts.longEdge }));
  res.addEventListener('change', () => { exportOpts.longEdge = Number(res.value); });
  const b1 = el('button', 'Export shot PNG'); b1.disabled = !shot; b1.addEventListener('click', () => exportShots('one'));
  const b2 = el('button', 'Export all PNGs'); b2.disabled = !shots.length; b2.addEventListener('click', () => exportShots('all'));
  const b3 = el('button', 'Shot list CSV'); b3.disabled = !shots.length;
  b3.addEventListener('click', () => download('hillboards-shot-list.csv', new Blob([shotListCsv(store.getState().project.shots)], { type: 'text/csv' })));
  const details = el('select', '', { title: 'Camera setup to go with each export', ariaLabel: 'Camera details' });
  for (const [v, t] of [['image', 'Details on image'], ['text', 'Details in text file'], ['both', 'Details on both'], ['none', 'No details']] as const) details.append(el('option', t, { value: v, selected: v === exportOpts.details }));
  details.addEventListener('change', () => { exportOpts.details = details.value as Details; rememberDetails(); });
  const pickInfo = el('button', 'Choose details…');
  pickInfo.addEventListener('click', chooseDetails);
  exp.append(adv(chk('Frame lines', 'frameLines')), adv(details), adv(pickInfo), adv(res), b1, b2, adv(b3));
  strip.append(exp);
}

const structureChanged = (a: Project, b: Project) =>
  a.walls !== b.walls || a.openings !== b.openings || a.props !== b.props || a.models !== b.models || a.gridStep !== b.gridStep;
store.subscribe((s, prev) => {
  if (s.project !== prev.project) {
    if (structureChanged(s.project, prev.project)) rebuildScene(s.project);
    else if (s.project.figures !== prev.project.figures) { syncFigures(s.project); updateHighlight(); }
    if (s.project.camera !== prev.project.camera) rigMarker.update(s.project.camera);
    if (s.project.lights !== prev.project.lights) rebuildLights(s.project);
    if (s.project.scan !== prev.project.scan || s.mode !== prev.mode) { void syncScan(s.project); }
    syncScanPanel();
    if (s.project.look !== prev.project.look) setShadows(shadowsWanted());
  } else if (s.selection !== prev.selection) updateHighlight();
  syncCamPanel();
  syncStrip();
  syncHandles();
  if (s.tool !== prev.tool || s.propKind !== prev.propKind) ghostKey = '';
  syncUi();
});
rebuildScene(store.getState().project);
rigMarker.update(store.getState().project.camera);
rebuildLights(store.getState().project);
void syncScan(store.getState().project);
syncScanPanel();
setShadows(shadowsWanted());
syncUi();
syncCamPanel();
syncStrip();

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) {
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
}
/** Draw the camera's picture over the bottom-right of the editing view, and fit its border to it. */
function renderPip() {
  const show = pipOn && store.getState().mode !== 'camera' && !document.body.classList.contains('touch');
  pipBox.style.display = show ? 'block' : 'none';
  if (!show) return;
  const W = canvas.clientWidth, H = canvas.clientHeight, pad = 10;
  const ratio = aspectRatio(store.getState().project.camera.aspect);
  let w = Math.round(Math.max(200, Math.min(360, W * 0.3))), h = Math.round(w / ratio);
  const tallest = Math.round(H * 0.4);
  if (h > tallest) { h = tallest; w = Math.round(h * ratio); }
  const x = W - w - pad, y = H - h - pad;
  const { left, top } = canvas.getBoundingClientRect();
  Object.assign(pipBox.style, { left: `${left + x}px`, top: `${top + y}px`, width: `${w}px`, height: `${h}px` });
  // what you are about to place is not in the shot
  const aids = [preview, dot, openingGhost, ghost, castGhost].filter((o): o is NonNullable<typeof o> => !!o);
  const were = aids.map((o) => o.visible);
  aids.forEach((o) => { o.visible = false; });
  applyRig(viewCam, store.getState().project.camera);
  const pr = renderer.getPixelRatio();
  renderer.setViewport(x, H - y - h, w, h);
  renderer.setScissor(x, H - y - h, w, h);
  renderer.setScissorTest(true);
  renderLookView(viewCam, Math.round(w * pr), Math.round(h * pr), null);
  renderer.setScissorTest(false);
  aids.forEach((o, i) => { o.visible = were[i]; });
}
renderer.setAnimationLoop(() => {
  resize();
  syncTouchBar();
  if (store.getState().mode === 'camera') { pipBox.style.display = 'none'; renderMulti(); layoutDom(); return; }
  layoutDom();
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
  renderer.setClearColor(0x1b1d21);
  frames.forEach((f) => { f.scale.y = 1; });
  if (grid) grid.visible = true;
  controls.update(); applyCutaway(); applyScanView('edit', cam.position); helper?.update(); handles.update(); renderer.render(scene, cam);
  renderPip();
});

// ---------- Help, backup and last-resort error messages ----------
async function makeBackup() {
  try {
    await saveCurrentRoom();
    download(`hillboards-backup-${new Date().toISOString().slice(0, 10)}.json`, new Blob([await backupJson(store.getState().project, currentRoomId)], { type: 'application/json' }));
  } catch (err) { toast('Could not make the backup: ' + (err instanceof Error ? err.message : err), { error: true }); }
}
async function restoreFrom(backup: Backup) {
  try {
    await saveCurrentRoom();
    const project = await restoreBackup(backup);
    stopDrawing(); setCastAdd(null);
    store.getState().load(project);
    setCurrentRoom(backup.currentRoom);
    installedIds().then((ids) => { ids.forEach((i) => { installed.add(i); reloadPerson(i); }); });
    viewPreset('fit');
    say(`Restored the backup: ${backup.rooms.length} rooms, ${backup.people.length} downloaded people.`);
  } catch (err) { toast('Could not restore the backup: ' + (err instanceof Error ? err.message : err), { error: true }); }
}
const help = buildHelp({ backup: () => void makeBackup() });
// Offer the Mac app to people using a Mac in a browser.
if (!DESKTOP && /Mac/.test(navigator.platform) && !navigator.maxTouchPoints) {
  const b = el('button', 'Mac app', { id: 'get-app', title: 'Download HillBoards as a Mac app' });
  iconButton(b, 'save', 'Mac app');
  b.addEventListener('click', () => help.open('Mac app'));
  document.getElementById('help')!.before(b);
}
document.getElementById('help')!.addEventListener('click', () => help.open());
help.openOnFirstVisit();
for (const type of ['error', 'unhandledrejection'] as const) {
  addEventListener(type, () => toast('Something went wrong. Your work is autosaved; reload the page if things look stuck.', { error: true }));
}

// Installed and offline use (built app only: in development it would serve stale files).
if (import.meta.env.PROD && location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next?.addEventListener('statechange', () => {
        if (next.state === 'installed' && navigator.serviceWorker.controller) say('A new version of HillBoards is ready. Close all its windows and open it again to use it.');
      });
    });
  }).catch((e) => console.warn('Offline copy not available', e));
}
// Ask the browser not to clear saved rooms and downloaded people when it runs short of space.
navigator.storage?.persist?.().catch(() => {});

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__previs = { cam, controls, store, figViews, THREE, topCam, viewRects: () => viewRects, scene, scanGroup, viewCam, snapWalls };
