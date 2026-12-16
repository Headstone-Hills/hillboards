import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FURNITURE, KIT_SCALE, type Category, type FurnitureItem, type Mount } from './furnitureData.ts';

export type { Category, Mount };

export interface CatalogEntry {
  key: string;
  label: string;
  /** A fresh object: origin at the floor centre of the piece, back at -z, front facing +z. Its model streams in. */
  build(): THREE.Object3D;
  /** Where it sits: floor, on a wall face, or hanging from the ceiling. */
  mount: Mount;
  /** Floor pieces that turn their back to a nearby wall and push up against it. */
  backToWall: boolean;
  category: Category;
  /** Natural size (w, h, d) in metres. */
  size: [number, number, number];
}

/** Models are Kenney's Furniture Kit (CC0), shipped in public/furniture/. */
const loader = new GLTFLoader();
const models = new Map<string, Promise<THREE.Object3D>>();
function furnitureModel(key: string): Promise<THREE.Object3D> {
  let p = models.get(key);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}furniture/${key}.glb`).then((g) => {
      const obj = g.scene;
      obj.scale.setScalar(KIT_SCALE);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const c = box.getCenter(new THREE.Vector3());
      obj.position.set(-c.x, -box.min.y, -c.z); // centred on x/z, base on y = 0
      const holder = new THREE.Group();
      holder.add(obj);
      return holder;
    });
    models.set(key, p);
  }
  return p;
}
export const loadFurniture = furnitureModel;

const hitMat = new THREE.MeshBasicMaterial({ visible: false });
function entryOf(it: FurnitureItem): CatalogEntry {
  return {
    ...it,
    build() {
      const g = new THREE.Group();
      // An invisible box of the right size: selectable and measurable before the model has streamed in.
      const hit = new THREE.Mesh(new THREE.BoxGeometry(...it.size), hitMat);
      hit.position.y = it.size[1] / 2;
      g.add(hit);
      furnitureModel(it.key).then((m) => {
        const o = m.clone(true);
        o.traverse((c) => { c.userData.propRoot = g; if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
        g.add(o);
      }).catch(() => {});
      return g;
    },
  };
}

export const CATALOG: CatalogEntry[] = FURNITURE.map(entryOf);

/** Names used by projects saved before the Kenney kit replaced the first built-in set. */
const LEGACY: Record<string, string> = { sofa: 'loungeSofa', bed: 'bedDouble', counter: 'kitchenCabinet', fridge: 'kitchenFridgeLarge', shelf: 'bookcaseOpen', plant: 'pottedPlant', crate: 'cardboardBoxClosed', coffeetable: 'tableCoffee', tvstand: 'cabinetTelevision', armchair: 'loungeChair', stool: 'stoolBar', floorlamp: 'lampRoundFloor', rug: 'rugRectangle', bin: 'trashcan', vanity: 'bathroomSink', bathtub: 'bathtub', washer: 'washer', officechair: 'chairDesk', ceilinglight: 'lampSquareCeiling', fan: 'ceilingFan', wardrobe: 'bookcaseClosedDoors', dresser: 'sideTableDrawers', nightstand: 'cabinetBedDrawer', mirror: 'bathroomMirror', sconce: 'lampWall', clock: 'lampWall' };

export const catalogEntry = (key: string): CatalogEntry | undefined => CATALOG.find((c) => c.key === (LEGACY[key] ?? key));

export const naturalSize = (key: string): [number, number, number] => catalogEntry(key)?.size ?? [1, 1, 1];
export const mountOf = (key: string): Mount => catalogEntry(key)?.mount ?? 'floor';
