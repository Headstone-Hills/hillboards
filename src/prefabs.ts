/**
 * Ready-made rooms. Layout types and room sizes follow common interior-design practice (single-wall, galley, L and U
 * kitchens; three-quarter and family bathrooms; and so on); the arrangements themselves are drawn here.
 *
 * Everything is in feet, inside the walls, measured from the back left (north-west) corner. North is the back wall,
 * the door is usually in the south one.
 */
import { FURNITURE } from './furnitureData.ts';
import { OPENING_DEFAULTS } from './openings.ts';
import type { Opening, Prop, Wall } from './store.ts';
import type { Vec2 } from './snap.ts';

export type Side = 'N' | 'E' | 'S' | 'W';
export type Face = 'n' | 'e' | 's' | 'w';
/** A piece backed against (or hung on) a wall, `at` feet along it; or standing free at x, z facing a way. */
export type Item =
  | { k: string; on: Side; at: number; y?: number; out?: number; size?: [number, number, number] }
  | { k: string; x: number; z: number; face?: Face; y?: number; size?: [number, number, number] };
export interface Gap { kind: 'door' | 'window'; on: Side; at: number; width?: number; height?: number; sill?: number }
export interface Prefab { id: string; name: string; type: string; w: number; d: number; h?: number; gaps: Gap[]; items: Item[] }

const FT = 0.3048;
export const WALL_FT = 0.5;
export const pieceOf = (k: string) => FURNITURE.find((f) => f.key === k);

const on = (k: string, side: Side, at: number, extra: { y?: number; out?: number; size?: [number, number, number] } = {}): Item => ({ k, on: side, at, ...extra });
const at = (k: string, x: number, z: number, face: Face = 's', extra: { y?: number; size?: [number, number, number] } = {}): Item => ({ k, x, z, face, ...extra });
const door = (side: Side, where: number, width?: number): Gap => ({ kind: 'door', on: side, at: where, width });
const win = (side: Side, where: number, width?: number, sill?: number, height?: number): Gap => ({ kind: 'window', on: side, at: where, width, sill, height });

/** Sizes for pieces whose natural size is too big for a room of real proportions. */
const TUB: [number, number, number] = [5.25, 2, 2.6];
/** Heights of the surfaces things stand on. */
const NIGHT = 1.74, TABLE = 2.13, DESK = 2.53, TVSTAND = 2.03, COUNTER = 2.95;

/** A pair of bedside tables with lamps, either side of a bed on the north wall. */
const bedside = (bed: number, half: number): Item[] => [-1, 1].flatMap((s) => [
  on('cabinetBedDrawer', 'N', bed + s * (half + 0.95)),
  at('lampRoundTable', bed + s * (half + 0.95), 0.75, 's', { y: NIGHT }),
]);
/** Chairs down both long sides of a table centred on x, z. */
const seats = (chair: string, x: number, z: number, dx: number[], half = 2): Item[] =>
  dx.flatMap((o) => [at(chair, x + o, z - half, 's'), at(chair, x + o, z + half, 'n')]);
const run = (side: Side, start: number, keys: string[], step = 2.85): Item[] => keys.flatMap((k, i) => (k ? [on(k, side, start + i * step)] : []));

export const PREFAB_TYPES = ['Bedroom', 'Living room', 'Kitchen', 'Bathroom', 'Dining room', 'Office', 'Specialty'];

export const PREFABS: Prefab[] = [
  // ---------- Bedrooms ----------
  { id: 'bed-small', name: 'Single bedroom', type: 'Bedroom', w: 10, d: 11, gaps: [door('S', 8), win('E', 5.5)], items: [
    on('bedSingle', 'N', 2.2), on('cabinetBedDrawer', 'N', 5.2), at('lampSquareTable', 5.2, 0.75, 's', { y: NIGHT }),
    on('desk', 'E', 2.6), at('chairDesk', 6.4, 2.6, 'e'), at('laptop', 8.8, 2.6, 'w', { y: DESK }),
    on('bookcaseOpen', 'W', 9), at('rugRound', 5.5, 7, 's', { size: [4.5, 0.05, 4.5] })] },
  { id: 'bed-queen', name: 'Queen bedroom', type: 'Bedroom', w: 12, d: 13, gaps: [door('S', 10), win('E', 5), win('W', 5)], items: [
    on('bedDouble', 'N', 6), ...bedside(6, 3.15), on('bookcaseClosedDoors', 'W', 9.5),
    on('sideTableDrawers', 'S', 4), at('plantSmall1', 3, 12.3, 'n', { y: 2.53 }), at('rugRectangle', 6, 9, 's', { size: [8, 0.05, 5] })] },
  { id: 'bed-primary', name: 'Primary bedroom', type: 'Bedroom', w: 14, d: 16, gaps: [door('S', 11.5), win('E', 4.5, 5), win('E', 11.5, 4)], items: [
    on('bedDouble', 'N', 7, { size: [6.8, 2.5, 7.4] }), ...bedside(7, 3.4), at('benchCushionLow', 7, 8.4, 'n'),
    on('bookcaseClosedDoors', 'W', 6), on('bookcaseClosedDoors', 'W', 8.7), at('loungeChair', 11.9, 9, 'w'),
    at('lampRoundFloor', 13, 6.2), on('sideTableDrawers', 'S', 4), on('televisionModern', 'S', 4, { y: 2.53 }),
    at('pottedPlant', 13, 0.9, 'n'), at('rugRectangle', 7, 9, 's')] },
  { id: 'bed-kids', name: 'Kids’ shared bedroom', type: 'Bedroom', w: 12, d: 12, gaps: [door('S', 9.8), win('N', 6)], items: [
    on('bedBunk', 'N', 2), on('bedSingle', 'N', 10), on('bookcaseOpenLow', 'W', 8.6), on('desk', 'S', 4.2),
    at('chairDesk', 4.2, 8.3, 's'), at('cardboardBoxOpen', 10.5, 8.2), at('rugRounded', 6, 7, 's', { size: [6, 0.05, 4.5] })] },

  // ---------- Living rooms ----------
  { id: 'living-apartment', name: 'Apartment living room', type: 'Living room', w: 12, d: 14, gaps: [door('S', 10), win('W', 7, 5)], items: [
    on('cabinetTelevision', 'N', 6), at('televisionModern', 6, 0.85, 's', { y: TVSTAND }),
    at('tableCoffee', 6, 6.5), at('loungeSofa', 6, 9.8, 'n'), on('bookcaseOpen', 'E', 3.5),
    at('lampRoundFloor', 1.6, 10), at('pottedPlant', 11, 1.2), at('rugRectangle', 6, 7, 's', { size: [8, 0.05, 6] })] },
  { id: 'living-family', name: 'Family room', type: 'Living room', w: 16, d: 18, gaps: [door('S', 13.5), win('W', 5, 5), win('W', 12, 5)], items: [
    on('cabinetTelevisionDoors', 'N', 8), at('televisionModern', 8, 0.85, 's', { y: TVSTAND }),
    on('speaker', 'N', 4.2), on('speaker', 'N', 11.8), at('tableCoffee', 8, 7), at('loungeSofa', 8, 11, 'n'),
    at('loungeChair', 3, 7, 'e'), at('loungeChair', 13, 7, 'w'), on('bookcaseClosedWide', 'E', 12),
    at('sideTable', 8, 13.3, 'n', { size: [5, 2.53, 1.44] }), at('pottedPlant', 15, 1.2), at('rugRectangle', 8, 8)] },
  { id: 'living-sectional', name: 'Sectional lounge', type: 'Living room', w: 15, d: 16, gaps: [door('S', 12.5), win('E', 6, 6)], items: [
    at('loungeSofaCorner', 3.25, 12.75, 'n'), at('tableCoffeeSquare', 7, 7.8), on('cabinetTelevision', 'N', 7.5),
    at('televisionModern', 7.5, 0.85, 's', { y: TVSTAND }), at('loungeChairRelax', 12, 9, 'w'),
    on('bookcaseClosed', 'W', 3), on('bookcaseOpen', 'W', 5.7), at('lampSquareFloor', 1, 1), at('rugSquare', 7, 8.4, 's', { size: [7, 0.05, 7] })] },
  { id: 'living-parlour', name: 'Formal sitting room', type: 'Living room', w: 14, d: 15, gaps: [door('S', 7), win('W', 4), win('E', 4)], items: [
    at('loungeDesignSofa', 7, 4, 's'), at('loungeDesignSofa', 7, 10, 'n'), at('tableCoffeeGlass', 7, 7),
    on('bookcaseClosedWide', 'N', 7), on('lampWall', 'N', 3, { y: 5.5 }), on('lampWall', 'N', 11, { y: 5.5 }),
    on('sideTable', 'W', 10), at('radio', 0.9, 10, 'e', { y: 2.53 }), at('pottedPlant', 1.2, 13.8), at('pottedPlant', 12.8, 13.8),
    at('ceilingFan', 7, 7), at('rugRectangle', 7, 7, 's', { size: [9, 0.05, 8] })] },

  // ---------- Kitchens ----------
  { id: 'kitchen-single', name: 'Single-wall kitchen', type: 'Kitchen', w: 15, d: 10, gaps: [door('S', 13), win('W', 5)], items: [
    ...run('N', 1.6, ['kitchenFridge', 'kitchenCabinetDrawer', 'kitchenSink', 'kitchenCabinet', 'kitchenStove']),
    on('hoodModern', 'N', 13, { y: 5.5 }), on('kitchenCabinetUpper', 'N', 4.45, { y: 4.7 }), on('kitchenCabinetUpper', 'N', 10.15, { y: 4.7 }),
    at('kitchenCoffeeMachine', 4.45, 1, 's', { y: COUNTER }), at('toaster', 10.15, 1, 's', { y: COUNTER }),
    at('tableRound', 5, 7, 's', { size: [3.5, 2.4, 3.5] }), at('chair', 2.7, 7, 'e'), at('chair', 7.3, 7, 'w')] },
  { id: 'kitchen-galley', name: 'Galley kitchen', type: 'Kitchen', w: 10, d: 13, gaps: [door('S', 5), win('N', 5, 4, 3.5, 3.5)], items: [
    ...run('W', 1.6, ['kitchenFridge', 'kitchenCabinetDrawer', 'kitchenStove', 'kitchenCabinet']),
    ...run('E', 1.6, ['kitchenCabinet', 'kitchenSink', 'kitchenCabinetDrawer', 'kitchenCabinet']),
    on('hoodLarge', 'W', 7.3, { y: 5.5 }), on('kitchenCabinetUpper', 'W', 4.45, { y: 4.7 }), on('kitchenCabinetUpper', 'W', 10.15, { y: 4.7 }),
    at('kitchenMicrowave', 9, 10.15, 'w', { y: COUNTER }), at('kitchenCoffeeMachine', 9, 1.6, 'w', { y: COUNTER })] },
  { id: 'kitchen-l', name: 'L-shaped kitchen', type: 'Kitchen', w: 14.5, d: 13, gaps: [door('S', 11.7), win('E', 6, 5), win('N', 7.3, 3, 3.6, 3)], items: [
    at('kitchenCabinetCornerInner', 1.55, 1.55), ...run('N', 4.45, ['kitchenCabinetDrawer', 'kitchenSink', 'kitchenCabinet', 'kitchenFridge']),
    ...run('W', 4.45, ['kitchenCabinet', 'kitchenStove', 'kitchenCabinetDrawer']), on('hoodModern', 'W', 7.3, { y: 5.5 }),
    at('table', 8, 8, 's', { size: [4.5, 2.13, 3] }), ...seats('chairCushion', 8, 8, [-1.1, 1.1])] },
  { id: 'kitchen-u', name: 'U-shaped kitchen', type: 'Kitchen', w: 12, d: 13, gaps: [door('S', 6), win('N', 6, 3.5, 3.6, 3)], items: [
    at('kitchenCabinetCornerInner', 1.55, 1.55, 's'), at('kitchenCabinetCornerInner', 10.45, 1.55, 'w'),
    ...run('N', 4.45, ['kitchenCabinet', 'kitchenSink'], 2.95), ...run('W', 4.45, ['kitchenCabinet', 'kitchenStove', 'kitchenCabinetDrawer']),
    ...run('E', 4.45, ['kitchenCabinetDrawer', 'kitchenCabinet', 'kitchenFridge']), on('hoodLarge', 'W', 7.3, { y: 5.5 }),
    at('kitchenBlender', 11, 4.45, 'w', { y: COUNTER }), at('toaster', 4.45, 1, 's', { y: COUNTER })] },

  // ---------- Bathrooms ----------
  { id: 'bath-powder', name: 'Powder room', type: 'Bathroom', w: 6, d: 6, gaps: [door('S', 3, 2.67)], items: [
    on('toiletSquare', 'N', 1.6), on('bathroomSink', 'E', 1.8), on('bathroomMirror', 'E', 1.8, { y: 3.9 }),
    at('trashcan', 0.8, 3.6, 's', { size: [1, 1.6, 1.1] }), at('rugDoormat', 3.6, 3.2)] },
  { id: 'bath-full', name: 'Family bathroom', type: 'Bathroom', w: 9, d: 8, gaps: [door('S', 7), win('N', 6.4, 2.5, 4.5, 2.5)], items: [
    on('bathtub', 'W', 2.7, { size: TUB }), on('toilet', 'N', 4.6), on('bathroomSinkSquare', 'E', 2.2),
    on('bathroomMirror', 'E', 2.2, { y: 3.9 }), on('bathroomCabinet', 'S', 2.4), at('rugDoormat', 4, 4.2, 'e')] },
  { id: 'bath-shower', name: 'Shower room', type: 'Bathroom', w: 8, d: 7, gaps: [door('S', 6), win('E', 3.5, 2, 4.5, 2)], items: [
    on('shower', 'W', 1.9), on('toilet', 'N', 5.6), on('bathroomSink', 'S', 1.9), on('bathroomMirror', 'S', 1.9, { y: 3.9 }),
    at('rugDoormat', 4.6, 3.4, 'e')] },
  { id: 'bath-primary', name: 'Primary bathroom', type: 'Bathroom', w: 12, d: 11, gaps: [door('S', 10), win('N', 6, 4, 4.5, 2.5)], items: [
    on('bathtub', 'N', 4, { size: [6, 2.1, 3] }), on('showerRound', 'E', 2), on('toilet', 'W', 8.5),
    on('bathroomSinkSquare', 'E', 6), on('bathroomCabinetDrawer', 'S', 5.2), on('bathroomMirror', 'E', 6, { y: 3.9 }),
    on('bathroomCabinet', 'W', 4.5), at('pottedPlant', 0.9, 6.3), at('rugRound', 6, 6.5, 's', { size: [3.5, 0.05, 3.5] })] },

  // ---------- Dining rooms ----------
  { id: 'dining-nook', name: 'Breakfast nook', type: 'Dining room', w: 9, d: 9, gaps: [door('S', 7), win('N', 4.5, 5)], items: [
    at('tableRound', 4.5, 4, 's', { size: [3.5, 2.4, 3.5] }), at('chair', 4.5, 1.7, 's'), at('chair', 4.5, 6.3, 'n'), at('chair', 2.2, 4, 'e'), at('chair', 6.8, 4, 'w'),
    at('pottedPlant', 0.9, 8), at('lampSquareCeiling', 4.5, 4)] },
  { id: 'dining-family', name: 'Six-seat dining room', type: 'Dining room', w: 12, d: 14, gaps: [door('S', 10), win('W', 7, 5)], items: [
    at('tableCloth', 6, 7, 's', { size: [6, 2.13, 3.2] }), ...seats('chairCushion', 6, 7, [-1.8, 0, 1.8], 2.1),
    on('sideTableDrawers', 'N', 6, { size: [5, 2.53, 1.5] }), at('lampRoundTable', 4.2, 0.8, 's', { y: 2.53 }),
    at('lampSquareCeiling', 6, 7), at('rugRectangle', 6, 7, 's', { size: [9, 0.05, 7] })] },
  { id: 'dining-formal', name: 'Banquet dining room', type: 'Dining room', w: 14, d: 20, h: 10, gaps: [door('S', 12), win('W', 6, 4), win('W', 14, 4), win('E', 6, 4), win('E', 14, 4)], items: [
    at('table', 7, 10, 'e', { size: [11, 2.13, 3.8] }),
    ...[-4, -1.35, 1.35, 4].flatMap((o) => [at('chairModernCushion', 4.4, 10 + o, 'e'), at('chairModernCushion', 9.6, 10 + o, 'w')]),
    at('chairRounded', 7, 3.6, 's'), at('chairRounded', 7, 16.4, 'n'), on('bookcaseClosedWide', 'N', 7),
    at('plantSmall2', 7, 8, 's', { y: TABLE }), at('plantSmall3', 7, 12, 's', { y: TABLE }), at('lampSquareCeiling', 7, 7), at('lampSquareCeiling', 7, 13)] },
  { id: 'dining-bar', name: 'Dining room with bar', type: 'Dining room', w: 14, d: 13, gaps: [door('S', 11.5), win('E', 5, 5)], items: [
    at('kitchenBar', 3.6, 3.2), at('kitchenBar', 6.45, 3.2), at('kitchenBarEnd', 8.2, 3.2), at('stoolBar', 3, 4.9, 'n'), at('stoolBar', 5, 4.9, 'n'), at('stoolBar', 7, 4.9, 'n'),
    on('bookcaseOpenLow', 'N', 4.5), on('bookcaseOpenLow', 'N', 7.2), at('table', 8, 9, 's', { size: [4.5, 2.13, 3] }), ...seats('chair', 8, 9, [-1.1, 1.1])] },

  // ---------- Offices ----------
  { id: 'office-home', name: 'Home office', type: 'Office', w: 10, d: 10, gaps: [door('S', 8), win('W', 5)], items: [
    on('desk', 'N', 4), at('chairDesk', 4, 3.3, 'n'), at('computerScreen', 4, 0.8, 's', { y: DESK }), at('computerKeyboard', 4, 1.8, 's', { y: DESK }),
    at('computerMouse', 5.3, 1.8, 's', { y: DESK }), on('bookcaseClosed', 'E', 2), on('bookcaseOpen', 'E', 4.8), at('loungeChair', 2, 7.8, 'e'), at('lampRoundFloor', 4.2, 9.3)] },
  { id: 'office-study', name: 'Writer’s study', type: 'Office', w: 12, d: 13, gaps: [door('S', 9.8), win('N', 6, 4)], items: [
    at('desk', 6, 5, 's'), at('chairDesk', 6, 3, 's'), at('laptop', 6, 5, 'n', { y: DESK }), at('books', 7.7, 5, 's', { y: DESK }),
    on('bookcaseClosedWide', 'W', 4), on('bookcaseClosedWide', 'E', 4), at('loungeChairRelax', 3, 10, 'e'), at('chairCushion', 6, 7.8, 'n'),
    at('rugRectangle', 6, 6, 's', { size: [8, 0.05, 6] })] },
  { id: 'office-shared', name: 'Shared office', type: 'Office', w: 16, d: 14, gaps: [door('S', 13.5), win('W', 7, 6), win('E', 7, 6)], items: [
    ...[3, 8, 13].flatMap((x) => [on('desk', 'N', x), at('chairDesk', x, 3.3, 'n'), at('computerScreen', x, 0.8, 's', { y: DESK }), at('computerKeyboard', x, 1.8, 's', { y: DESK })]),
    ...[3, 8].flatMap((x) => [on('desk', 'S', x), at('chairDesk', x, 10.7, 's'), at('computerScreen', x, 13.2, 'n', { y: DESK })]),
    at('trashcan', 15.4, 4.5, 's', { size: [1, 1.8, 1.1] }), at('pottedPlant', 11.2, 13)] },
  { id: 'office-meeting', name: 'Meeting room', type: 'Office', w: 14, d: 18, gaps: [door('S', 11.8), win('E', 9, 8)], items: [
    at('tableGlass', 7, 9, 'e', { size: [9, 2.4, 4] }),
    ...[-3, 0, 3].flatMap((o) => [at('chairDesk', 3.9, 9 + o, 'e'), at('chairDesk', 10.1, 9 + o, 'w')]),
    at('chairDesk', 7, 3.3, 's'), on('televisionModern', 'N', 7, { y: 4 }), on('cabinetTelevision', 'N', 7),
    at('laptop', 7, 7, 's', { y: 2.4 }), at('pottedPlant', 13, 1.2), at('pottedPlant', 1, 1.2)] },

  // ---------- Specialty ----------
  { id: 'spec-interrogation', name: 'Interrogation room', type: 'Specialty', w: 10, d: 12, gaps: [door('S', 8), win('W', 6, 6, 3.5, 3)], items: [
    at('table', 5, 5.5, 's', { size: [4, 2.4, 2.5] }), at('chair', 5, 3.4, 's'), at('chair', 4, 7.6, 'n'), at('chair', 6, 7.6, 'n'), at('lampSquareCeiling', 5, 5.5)] },
  { id: 'spec-cafe', name: 'Coffee shop', type: 'Specialty', w: 18, d: 22, h: 11, gaps: [door('S', 15, 3.5), win('S', 6, 8, 2, 6), win('W', 14, 7, 2, 6)], items: [
    at('kitchenBar', 5, 4.5), at('kitchenBar', 7.85, 4.5), at('kitchenBar', 10.7, 4.5), at('kitchenCoffeeMachine', 5, 4.5, 'n', { y: 2.75 }),
    ...run('N', 3, ['kitchenCabinet', 'kitchenSink', 'kitchenCabinetDrawer', 'kitchenFridge']),
    at('stoolBar', 5.5, 6.2, 'n'), at('stoolBar', 8, 6.2, 'n'), at('stoolBar', 10.5, 6.2, 'n'),
    ...[[4, 11.5], [13.5, 11.5], [4, 17], [11, 16]].flatMap(([x, z]) => [at('tableRound', x, z, 's', { size: [2.6, 2.4, 2.6] }), at('chairRounded', x - 2, z, 'e'), at('chairRounded', x + 2, z, 'w')]),
    at('loungeDesignChair', 16, 7, 'w'), at('pottedPlant', 17, 1.2), at('pottedPlant', 1, 21)] },
  { id: 'spec-bar', name: 'Dive bar', type: 'Specialty', w: 16, d: 24, gaps: [door('S', 12.5, 3.5), win('S', 4.5, 4, 4, 3)], items: [
    ...[4, 6.85, 9.7, 12.55, 15.4].map((z) => at('kitchenBar', 4.2, z, 'e')), ...[4, 6.5, 9, 11.5, 14].map((z) => at('stoolBarSquare', 5.9, z, 'w')),
    on('bookcaseOpen', 'W', 5), on('bookcaseOpen', 'W', 8), on('bookcaseOpen', 'W', 11), on('kitchenFridgeSmall', 'W', 14),
    ...[5, 10.5, 16].flatMap((z) => [on('table', 'E', z, { size: [3, 2.4, 3.2] }), at('chair', 14.3, z - 2.1, 's'), at('chair', 14.3, z + 2.1, 'n')]),
    on('televisionVintage', 'N', 8, { y: 5.5 }), on('speakerSmall', 'N', 2), on('speakerSmall', 'N', 14), at('tableCross', 9.5, 19, 's', { size: [3.5, 2.4, 2.5] })] },
  { id: 'spec-diner', name: 'Roadside diner', type: 'Specialty', w: 24, d: 16, gaps: [door('S', 12, 3.5), win('S', 4.5, 6, 2.5, 5), win('S', 19.5, 6, 2.5, 5), win('W', 11, 5), win('E', 11, 5)], items: [
    ...run('N', 6, ['kitchenFridge', 'kitchenCabinet', 'kitchenStove', 'kitchenSink', 'kitchenCabinetDrawer']),
    ...[5, 7.85, 10.7, 13.55, 16.4, 19.25].map((x) => at('kitchenBar', x, 5.2)), ...[5.5, 8.5, 11.5, 14.5, 17.5].map((x) => at('stoolBar', x, 6.8, 'n')),
    ...[3, 7.8, 16.2, 21].flatMap((x) => [at('table', x, 12.5, 'e', { size: [3, 2.4, 2.4] }), at('benchCushion', x, 10.3, 's', { size: [3, 3.1, 1.3] }), at('benchCushion', x, 14.7, 'n', { size: [3, 3.1, 1.3] })])] },
  { id: 'spec-classroom', name: 'Classroom', type: 'Specialty', w: 22, d: 24, h: 10, gaps: [door('E', 3), win('W', 7, 5), win('W', 16, 5)], items: [
    at('desk', 6, 4, 's'), at('chairDesk', 6, 2.2, 's'), at('books', 7.8, 4, 's', { y: DESK }),
    ...[4.5, 9, 13.5, 18].flatMap((x) => [9, 13.5, 18].flatMap((z) => [at('table', x, z, 's', { size: [2.6, 2.3, 1.7] }), at('chair', x, z + 1.6, 'n')])),
    on('bookcaseOpenLow', 'S', 4), on('bookcaseOpenLow', 'S', 6.7), on('bookcaseClosed', 'E', 21), at('trashcan', 21, 1, 's', { size: [1, 1.8, 1.1] })] },
  { id: 'spec-laundry', name: 'Laundromat', type: 'Specialty', w: 14, d: 20, gaps: [door('S', 11, 3.5), win('S', 4.5, 6, 2.5, 5)], items: [
    ...[2, 4.7, 7.4, 10.1, 12.8, 15.5].map((z) => on('washer', 'W', z)), ...[2, 4.7, 7.4, 10.1].map((z) => on('washerDryerStacked', 'E', z)),
    at('table', 7, 8, 'e', { size: [5, 3, 2.5] }), at('cardboardBoxOpen', 7, 7, 's', { y: 3, size: [1.6, 1, 1.2] }),
    at('bench', 7, 14, 'n'), at('bench', 7, 15.4, 's'), at('trashcan', 13, 13, 'w', { size: [1, 2.2, 1.1] }), at('ceilingFan', 7, 10)] },
  { id: 'spec-hospital', name: 'Hospital room', type: 'Specialty', w: 14, d: 15, gaps: [door('S', 11.5, 4), win('E', 7, 5)], items: [
    on('bedSingle', 'N', 6), on('cabinetBedDrawerTable', 'N', 3), on('cabinetBed', 'N', 9), on('computerScreen', 'N', 9.5, { y: 4.5 }),
    at('chairCushion', 10.5, 5, 'w'), at('loungeChair', 11.8, 10, 'w'), on('bathroomSink', 'W', 11), on('bathroomCabinet', 'W', 8),
    on('televisionModern', 'S', 5, { y: 6 }), at('coatRackStanding', 1, 14, 's')] },
  { id: 'spec-waiting', name: 'Waiting room', type: 'Specialty', w: 14, d: 16, gaps: [door('S', 11.5), door('N', 11.5), win('W', 8, 6)], items: [
    ...[3, 4.5, 6, 7.5].flatMap((z) => [on('chairModernFrameCushion', 'E', z + 2)]), ...[4, 5.5, 11, 12.5].map((z) => on('chairModernFrameCushion', 'W', z)),
    at('tableCoffeeGlassSquare', 7, 9), at('books', 7, 9, 's', { y: 1.5 }), on('desk', 'N', 4, { out: 2.6 }), at('chairDesk', 4, 1.3, 's'),
    at('computerScreen', 4, 3.6, 'n', { y: DESK }), at('pottedPlant', 1, 15), at('plantSmall1', 5.8, 3.8, 's', { y: DESK })] },
  { id: 'spec-studio', name: 'Podcast studio', type: 'Specialty', w: 11, d: 12, gaps: [door('S', 9)], items: [
    at('tableRound', 5.5, 6, 's', { size: [4, 2.4, 4] }), at('chairDesk', 5.5, 3, 's'), at('chairDesk', 2.6, 6, 'e'), at('chairDesk', 8.4, 6, 'w'),
    at('radio', 5.5, 6, 's', { y: 2.4 }), at('laptop', 4.4, 6, 'e', { y: 2.4 }), on('speaker', 'N', 1), on('speaker', 'N', 10),
    on('bookcaseClosedDoors', 'N', 5.5), on('lampWall', 'W', 3, { y: 6 }), on('lampWall', 'E', 3, { y: 6 }), at('rugRound', 5.5, 6, 's', { size: [7, 0.05, 7] })] },
];

// ---------- Turning a prefab into walls, openings and furniture ----------
const TURN: Record<Face, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
const INWARD: Record<Side, Face> = { N: 's', E: 'w', S: 'n', W: 'e' };

/** A placed piece in feet from the room's back left corner: centre, size, height of its base and turn. */
export interface Placed { k: string; x: number; z: number; y: number; rot: number; w: number; h: number; d: number; sized: boolean }

export function placePieces(p: Prefab): Placed[] {
  return p.items.map((it) => {
    const piece = pieceOf(it.k);
    if (!piece) throw new Error(`${p.id}: no furniture called ${it.k}`);
    const [w, h, d] = it.size ?? (piece.size.map((v) => v / FT) as [number, number, number]);
    let x: number, z: number, face: Face;
    if ('on' in it) {
      const off = d / 2 + (it.out ?? 0);
      face = INWARD[it.on];
      [x, z] = it.on === 'N' ? [it.at, off] : it.on === 'S' ? [it.at, p.d - off] : it.on === 'W' ? [off, it.at] : [p.w - off, it.at];
    } else { x = it.x; z = it.z; face = it.face ?? 's'; }
    const y = piece.mount === 'ceiling' ? (p.h ?? 9) - h : it.y ?? 0;
    return { k: it.k, x, z, y, rot: TURN[face], w, h, d, sized: !!it.size };
  });
}

export function buildPrefab(p: Prefab, id: () => string): { walls: Wall[]; openings: Opening[]; props: Prop[]; wallHeight: number; camera: Vec2 } {
  const height = (p.h ?? 9) * FT, half = WALL_FT / 2;
  // the walls' centre lines sit half a wall outside the room
  const x0 = -(p.w / 2 + half) * FT, x1 = -x0, z0 = -(p.d / 2 + half) * FT, z1 = -z0;
  const corners: Vec2[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const walls: Wall[] = corners.map((a, i) => ({ id: id(), a, b: corners[(i + 1) % 4], height, thickness: WALL_FT * FT }));
  const openings: Opening[] = p.gaps.map((g) => {
    const d = OPENING_DEFAULTS[g.kind];
    const i = 'NESW'.indexOf(g.on);
    // walls run clockwise, so the south and west ones are measured from the far end
    const along = g.on === 'N' || g.on === 'E' ? g.at : (g.on === 'S' ? p.w : p.d) - g.at;
    return { id: id(), wallId: walls[i].id, kind: g.kind, t: (along + half) * FT, width: g.width ? g.width * FT : d.width, height: g.height ? g.height * FT : d.height, sill: g.sill !== undefined ? g.sill * FT : d.sill };
  });
  const props: Prop[] = placePieces(p).map((q) => ({
    id: id(), kind: q.k, pos: [(q.x - p.w / 2) * FT, (q.z - p.d / 2) * FT], rot: q.rot,
    ...(q.y ? { y: q.y * FT } : {}), ...(q.sized ? { size: [q.w * FT, q.h * FT, q.d * FT] as [number, number, number] } : {}),
  }));
  return { walls, openings, props, wallHeight: height, camera: [0, (p.d / 2 - 0.8) * FT] };
}
