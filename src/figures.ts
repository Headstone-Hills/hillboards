import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { JOINT_KEYS, REFERENCE, clonePose, effectiveDelta, isPose, presetPose, type JointKey, type Pose, type Rest } from './pose.ts';
import { PEOPLE, getPerson } from './people.ts';
import type { Figure, FigureType } from './store.ts';

export { PRESETS, presetPose } from './pose.ts';

export const DEFAULT_HEIGHT: Record<FigureType, number> = { male: 1.8, female: 1.68, child: 1.25 };
export const HEIGHT_RANGE: Record<FigureType, [number, number]> = { male: [1.5, 2.1], female: [1.4, 1.95], child: [0.9, 1.6] };

/** People from Microsoft Rocketbox (MIT licence), shipped in public/cast/<id>/. */
export interface Character { id: string; type: FigureType; label: string; hair: boolean }
const c = (id: string, type: FigureType, label: string, hair = false): Character => ({ id, type, label, hair });
export const CHARACTERS: Character[] = [
  c('Female_Adult_01', 'female', 'Woman, pink shirt', true), c('Female_Adult_02', 'female', 'Woman, white blouse and skirt', true),
  c('Female_Adult_04', 'female', 'Woman, brown jacket'), c('Female_Adult_09', 'female', 'Woman, grey cardigan', true),
  c('Female_Adult_13', 'female', 'Woman, short grey hair'), c('Female_Adult_17', 'female', 'Woman, green top', true),
  c('Male_Adult_02', 'male', 'Man, cream sweater', true), c('Male_Adult_03', 'male', 'Older man, blazer', true),
  c('Male_Adult_05', 'male', 'Man, tan vest', true), c('Male_Adult_12', 'male', 'Man, denim jacket', true),
  c('Male_Adult_14', 'male', 'Man, grey shirt', true), c('Male_Adult_18', 'male', 'Man, grey hoodie'),
  c('Female_Child_01', 'child', 'Girl, pink top'), c('Male_Child_02', 'child', 'Boy, orange shirt'),
];
/** Any person by id: one shipped with the app, or one from the library that can be downloaded. */
export function characterById(id: string | undefined): Character | undefined {
  const own = CHARACTERS.find((x) => x.id === id);
  if (own) return own;
  const p = PEOPLE.find((x) => x.id === id);
  return p && { id: p.id, type: p.type, label: p.label, hair: false };
}
const fallback = (type: FigureType) => CHARACTERS.find((x) => x.type === type)!;
export const characterOf = (f: Pick<Figure, 'model' | 'type'>): Character => characterById(f.model) ?? fallback(f.type);

const BONE: Record<JointKey, string> = {
  root: 'Bip01', pelvis: 'Bip01_Pelvis', spine: 'Bip01_Spine', torso: 'Bip01_Spine1', chest: 'Bip01_Spine2', neck: 'Bip01_Neck', head: 'Bip01_Head',
  l_clav: 'Bip01_L_Clavicle', l_arm: 'Bip01_L_UpperArm', l_elbow: 'Bip01_L_Forearm', l_wrist: 'Bip01_L_Hand',
  r_clav: 'Bip01_R_Clavicle', r_arm: 'Bip01_R_UpperArm', r_elbow: 'Bip01_R_Forearm', r_wrist: 'Bip01_R_Hand',
  l_leg: 'Bip01_L_Thigh', l_knee: 'Bip01_L_Calf', l_ankle: 'Bip01_L_Foot',
  r_leg: 'Bip01_R_Thigh', r_knee: 'Bip01_R_Calf', r_ankle: 'Bip01_R_Foot',
};

interface Template {
  object: THREE.Object3D;
  /** Model height and rest joint positions, in the file's units (cm). */
  height: number;
  rest: Rest;
  world: Record<JointKey, THREE.Quaternion>;
  parentWorld: Record<JointKey, THREE.Quaternion>;
  local: Record<JointKey, THREE.Vector3>;
  /** Bone names in this file: the adults use the "Bip01" prefix, the children "Bip02". */
  names: Record<JointKey, string>;
}

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const templates = new Map<string, Promise<Template>>();
/** Forget a removed download so it is read again if it comes back. */
export const forgetCharacter = (id: string) => { templates.delete(id); };

/** Where a person's files are, and which texture each part of the model takes (by material name). */
async function filesOf(ch: Character): Promise<{ fbx: string; texture: (material: string) => { url: string; cut: boolean; blend?: boolean } }> {
  if (CHARACTERS.some((x) => x.id === ch.id)) {
    const base = `${import.meta.env.BASE_URL}cast/${ch.id}/`;
    return {
      fbx: base + 'model.fbx',
      texture: (m) => (/opacity/i.test(m) && ch.hair ? { url: base + 'hair.png', cut: true } : { url: base + (/head|opacity/i.test(m) ? 'head.jpg' : 'body.jpg'), cut: false }),
    };
  }
  const got = await getPerson(ch.id);
  if (!got) throw new Error('not downloaded on this computer');
  const urls = new Map(Object.entries(got.textures).map(([part, blob]) => [part, URL.createObjectURL(blob)]));
  const parts = [...urls.keys()].sort((a, b) => b.length - a.length); // "glasses_opacity" before "opacity"
  return {
    fbx: URL.createObjectURL(got.fbx),
    texture: (m) => {
      const part = parts.find((x) => x && m.toLowerCase().endsWith(x)) ?? (urls.has('body') ? 'body' : parts[0]);
      // Downloaded people keep their real see-through levels: face shields and lenses are part-clear.
      return { url: urls.get(part)!, cut: false, blend: /opacity/.test(part) };
    },
  };
}

function loadCharacter(ch: Character): Promise<Template> {
  let p = templates.get(ch.id);
  if (!p) {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => (/\.(tga|png|jpe?g|bmp)$/i.test(u) ? BLANK : u)); // the file names textures we replace below
    p = filesOf(ch).then((files) => new FBXLoader(manager).loadAsync(files.fbx).then((object) => ({ object, files }))).then(({ object, files }) => {
      const made = new Map<string, THREE.Material>();
      const material = (name: string) => {
        const t = files.texture(name);
        let m = made.get(t.url);
        if (!m) {
          const map = new THREE.TextureLoader().load(t.url);
          map.colorSpace = THREE.SRGBColorSpace;
          const see = t.blend ? { transparent: true, alphaTest: 0.05, side: THREE.DoubleSide } : t.cut ? { alphaTest: 0.4, side: THREE.DoubleSide } : {};
          made.set(t.url, (m = new THREE.MeshStandardMaterial({ map, roughness: 0.8, ...see })));
        }
        return m;
      };
      object.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const pick = (mt: THREE.Material) => material(mt.name);
        m.material = Array.isArray(m.material) ? m.material.map(pick) : pick(m.material);
      });
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object, true);
      const rest = {} as Rest;
      const world = {} as Template['world'], parentWorld = {} as Template['parentWorld'], local = {} as Template['local'];
      let prefix = 'Bip01';
      object.traverse((o) => { if (/^Bip\d+$/.test(o.name)) prefix = o.name; });
      const names = {} as Template['names'];
      for (const k of JOINT_KEYS) {
        names[k] = BONE[k].replace('Bip01', prefix);
        const bone = object.getObjectByName(names[k]);
        if (!bone) throw new Error(`${ch.id}: no bone ${names[k]}`);
        rest[k] = bone.getWorldPosition(new THREE.Vector3()).sub(new THREE.Vector3(0, box.min.y, 0));
        world[k] = bone.getWorldQuaternion(new THREE.Quaternion());
        parentWorld[k] = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
        local[k] = bone.position.clone();
      }
      return { object, height: box.max.y - box.min.y, rest, world, parentWorld, local, names };
    });
    templates.set(ch.id, p);
  }
  return p;
}

/** A figure in the scene: position, facing and build on the outside; a posed character, feet on its floor, inside. */
export class FigureView extends THREE.Group {
  figureId: string;
  data: Figure;
  pose: Pose;
  /** Rest skeleton in the units of `body` (a typical adult until the model has loaded). */
  rest: Rest = REFERENCE;
  /** Holds the model; its local space is the space the pose maths works in. */
  readonly body = new THREE.Group();
  private template: Template | null = null;
  private bones = new Map<JointKey, THREE.Object3D>();
  private meshes: THREE.SkinnedMesh[] = [];
  private characterId = '';
  private readonly placeholder: THREE.Mesh;
  /** Resolves when the current character is in the scene. */
  ready: Promise<void> = Promise.resolve();

  constructor(data: Figure) {
    super();
    this.data = data;
    this.figureId = data.id;
    this.pose = presetPose('Standing');
    this.userData.pick = { type: 'figure', id: data.id };
    this.placeholder = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    this.add(this.body, this.placeholder);
    this.apply(data);
  }

  /** Load the chosen person again (after a download or removal). */
  reload() { this.characterId = ''; this.apply(this.data); }

  apply(f: Figure) {
    this.data = f;
    this.position.set(f.pos[0], f.y ?? 0, f.pos[1]);
    this.rotation.y = f.rot;
    this.scale.set(f.build, 1, f.build);
    this.placeholder.scale.y = f.height;
    this.placeholder.position.y = f.height / 2;
    // Poses saved by the old mannequins don't fit these skeletons: fall back to the preset they started from.
    this.pose = isPose(f.pose) ? clonePose(f.pose) : presetPose(f.preset.replace(' (edited)', ''));
    const ch = characterOf(f);
    if (ch.id !== this.characterId) this.load(ch);
    else this.refresh();
  }

  private load(ch: Character, as = ch.id) {
    this.characterId = as;
    this.ready = loadCharacter(ch).then((t) => {
      if (this.characterId !== as) return;
      const model = cloneSkinned(t.object);
      this.body.clear();
      this.body.add(model);
      this.template = t;
      this.rest = t.rest;
      this.bones = new Map(JOINT_KEYS.map((k) => [k, model.getObjectByName(t.names[k])!]));
      this.meshes = [];
      model.traverse((o) => {
        o.userData.figureRoot = this;
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
        this.meshes.push(m);
      });
      this.remove(this.placeholder);
      this.refresh();
    }).catch((e) => {
      console.warn('Could not load character', ch.id, e);
      templates.delete(ch.id);
      // A downloaded person that isn't on this computer: stand in someone who is.
      const sub = fallback(ch.type);
      if (ch.id !== sub.id && this.characterId === as) this.load(sub, as);
    });
    this.placeholder.userData.figureRoot = this;
    if (!this.template) this.add(this.placeholder);
  }

  /** Put `this.pose` on the bones and stand the figure on its floor. */
  refresh() {
    const t = this.template;
    if (!t) return;
    this.body.scale.setScalar(this.data.height / t.height);
    for (const k of JOINT_KEYS) {
      // local = parentRestWorld⁻¹ · delta · restWorld (the parent's own pose cancels out)
      this.bones.get(k)!.quaternion.copy(t.parentWorld[k]).invert().multiply(effectiveDelta(this.pose, k)).multiply(t.world[k]);
    }
    const shift = new THREE.Vector3(...(this.pose.offset ?? [0, 0, 0])).multiplyScalar(t.rest.root.y).applyQuaternion(t.parentWorld.root.clone().invert());
    this.bones.get('root')!.position.copy(t.local.root).add(shift);
    this.dropToFloor();
  }

  /** Middle of the posed body as seen from above, as an offset from the figure's position before turning, metres. */
  middle(): [number, number] {
    this.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3(), toLocal = this.matrixWorld.clone().invert();
    for (const m of this.meshes) {
      m.skeleton.update();
      for (let i = 0; i < m.geometry.attributes.position.count; i++) box.expandByPoint(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(toLocal));
    }
    if (box.isEmpty()) return [0, 0];
    const c = box.getCenter(v);
    return [c.x * this.scale.x, c.z * this.scale.z];
  }

  /** Lowest point of the posed figure rests on its floor. */
  dropToFloor() {
    this.body.position.y = 0;
    this.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const m of this.meshes) {
      m.skeleton.update();
      const n = m.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) box.expandByPoint(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld));
    }
    if (box.isEmpty()) return;
    this.body.position.y = -(box.min.y - this.getWorldPosition(v).y);
    this.updateMatrixWorld(true);
    for (const m of this.meshes) { m.computeBoundingSphere(); m.computeBoundingBox(); }
  }

  /** World position of a joint. */
  joint(k: JointKey, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bones.get(k);
    return b ? b.getWorldPosition(out) : this.getWorldPosition(out);
  }

  /** The posable joint that drives the surface under a raycast hit. */
  jointAt(hit: THREE.Intersection): JointKey | null {
    const m = hit.object as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || !hit.face) return null;
    const idx = m.geometry.attributes.skinIndex, wt = m.geometry.attributes.skinWeight;
    let best = 0, bw = -1;
    for (let i = 0; i < 4; i++) if (wt.getComponent(hit.face.a, i) > bw) { bw = wt.getComponent(hit.face.a, i); best = idx.getComponent(hit.face.a, i); }
    const byName = new Map(JOINT_KEYS.map((k) => [this.template!.names[k], k]));
    for (let o: THREE.Object3D | null = m.skeleton.bones[best]; o; o = o.parent) {
      const k = byName.get(o.name);
      if (k) return k;
    }
    return null;
  }
}
