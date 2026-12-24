// Where everything sits in the club. Pure data and math (no three.js), so the
// same numbers drive the visuals, the colliders and the seats.
//
// Plan view, metres. x runs left to right, z from the screen wall (back,
// z = -9) to the doorway (front, z = +9). Facing the screen from the door:
//
//   +------------------- screen wall --------------------+
//   |          [ raised stage, DJ booth at the back ]     |
//   | bar      [ benches on each side of the stage   ]    |  lounge
//   | (left    =============== steps ===============      |  (right wall,
//   |  wall)                                              |   sofas)
//   |               low seats around a table              |
//   |  planter                                  planter   |
//   +----------------------- doorway --------------------+

import { ROOM, type Seat } from './lobbyMath';
import { SECTIONAL_SEAT, boothSeats } from './games/stations';
import { TERRACE_SEATS, terraceHeightAt } from './gardenLayout';
import { CANOE_SEATS } from './canoes';

export interface Box { x: number; z: number; w: number; d: number; h: number; y?: number }
export interface Spot { x: number; z: number; r: number }

/** The raised stage in front of the screen wall (dance floor and DJ). */
export const STAGE = { x0: -7, x1: 7, z0: -8.7, z1: -3.8, height: 0.3 } as const;
/** Two steps run the full width of the stage front. */
export const STEP_DEPTH = 0.45;

/** The animated screen that covers the back wall. */
export const SCREEN = { width: 17, height: 5.1, bottom: 0.4, z: ROOM.back + 0.06 } as const;

/** The DJ booth, on the stage, near the screen. */
export const DJ_BOOTH = { x: 0, z: -7.35, w: 3, d: 0.95, h: 1.05 } as const;
/** Where the DJ stands, close behind the decks (within arm's reach). */
export const DJ_SPOT: Spot = { x: 0, z: -7.97, r: 0 };
/**
 * The DJ gear on top of the booth, at real sizes, pushed to the DJ's side:
 * two turntables (45 x 35 cm, 30 cm platters) either side of a mixer.
 * x and z are relative to the booth centre.
 */
export const DJ_GEAR = {
  deckX: 0.43, z: -0.2,
  deck: { w: 0.45, h: 0.06, d: 0.35 }, platterR: 0.15, platterH: 0.016,
  mixer: { w: 0.32, h: 0.08, d: 0.36 },
} as const;

/** The bar runs along the left wall. The counter is between x0 and x1. */
export const BAR = { x0: -10.05, x1: -9.2, z0: -3, z1: 4.2, height: 1.08 } as const;
export const BARTENDER_SPOT: Spot = { x: -10.9, z: 0.6, r: Math.PI / 2 };

/** Pillars between the glass panels of the side walls. */
export const PILLARS: Array<{ x: number; z: number }> = [-6, 6].flatMap((z) => [
  { x: -ROOM.halfWidth + 0.45, z },
  { x: ROOM.halfWidth - 0.45, z },
]);

/** Square planters with plants, like the reference photo. */
export const PLANTERS: Box[] = [
  { x: -5.6, z: 5.3, w: 1.3, d: 1.3, h: 0.62 },
  { x: 5.6, z: 5.3, w: 1.3, d: 1.3, h: 0.62 },
  { x: -10.95, z: 7.6, w: 1, d: 1, h: 0.62 },
  { x: 10.95, z: 7.6, w: 1, d: 1, h: 0.62 },
  { x: 10.95, z: -7.85, w: 1, d: 1, h: 0.62 },
];

/** Seat heights (top of the cushion), metres from the floor. */
export const SEAT_HEIGHT = { stool: 0.8, sofa: 0.47, pouf: 0.45, bench: STAGE.height + 0.45 } as const;

/** Bar stools in front of the counter, facing the bar (-x). */
export const BAR_STOOLS: Spot[] = Array.from({ length: 7 }, (_, i) => ({ x: -8.55, z: -2.4 + i, r: -Math.PI / 2 }));

/** Lounge on the right wall: a sofa against the wall, a low table, two poufs. */
export const LOUNGES = [-3, 3].map((z) => ({
  sofa: { x: 11.05, z, r: -Math.PI / 2 },
  table: { x: 8.95, z, w: 0.9, d: 0.9, h: 0.38 },
  poufs: [z - 0.62, z + 0.62].map((pz) => ({ x: 7.75, z: pz, r: Math.PI / 2 })),
}));
export const SOFA_SIZE = { w: 2.3, d: 0.95, h: 0.85 } as const;

/** Benches on each side of the stage, facing the middle. */
export const BENCHES: Spot[] = [
  { x: -5.5, z: -5.9, r: Math.PI / 2 },
  { x: 5.5, z: -5.9, r: -Math.PI / 2 },
];
export const BENCH_SIZE = { w: 2.3, d: 0.75, h: 0.45 } as const;

/** Low seats around a table in the middle of the floor. */
export const PIT_TABLE = { x: 0, z: 2.4, w: 1.1, d: 1.1, h: 0.36 } as const;
export const PIT_POUFS: Spot[] = [
  { x: 0, z: 1.25, r: 0 },
  { x: 0, z: 3.55, r: Math.PI },
  { x: -1.15, z: 2.4, r: Math.PI / 2 },
  { x: 1.15, z: 2.4, r: -Math.PI / 2 },
];
export const POUF_SIZE = 0.62;

/** A point a little in front of a seat, where someone stands up. */
function exitFrom(s: Spot, distance: number): { exitX: number; exitZ: number } {
  return { exitX: s.x + Math.sin(s.r) * distance, exitZ: s.z + Math.cos(s.r) * distance };
}

/** Every place someone can sit. A body rotated by r faces (sin r, cos r). */
export const SEATS: Seat[] = [
  ...BAR_STOOLS.map((s, i) => ({
    id: `stool-${i}`, x: s.x, z: s.z, r: s.r, height: SEAT_HEIGHT.stool,
    exitX: s.x + 0.85, exitZ: s.z,
  })),
  ...LOUNGES.flatMap((l, i) => [
    ...[-0.6, 0.6].map((off, k) => {
      const spot = { x: l.sofa.x - 0.12, z: l.sofa.z + off, r: l.sofa.r };
      return { id: `sofa-${i}-${k}`, ...spot, height: SEAT_HEIGHT.sofa, exitX: 9.95, exitZ: spot.z };
    }),
    ...l.poufs.map((p, k) => ({ id: `pouf-${i}-${k}`, ...p, height: SEAT_HEIGHT.pouf, exitX: p.x - 0.85, exitZ: p.z })),
  ]),
  ...BENCHES.flatMap((b, i) => [-0.55, 0.55].map((off, k) => {
    const spot = { x: b.x, z: b.z + off, r: b.r };
    return { id: `bench-${i}-${k}`, ...spot, height: SEAT_HEIGHT.bench, ...exitFrom(spot, 0.9) };
  })),
  ...PIT_POUFS.map((p, i) => ({
    id: `pit-${i}`, ...p, height: SEAT_HEIGHT.pouf,
    // stand up away from the table
    exitX: p.x - Math.sin(p.r) * 0.85, exitZ: p.z - Math.cos(p.r) * 0.85,
  })),
  ...boothSeats().map((b) => ({ ...b, height: SECTIONAL_SEAT, ...exitFrom(b, 0.95) })),
  ...TERRACE_SEATS,
  ...CANOE_SEATS,
];

/** True when standing at the bar counter, close enough to order a drink. */
export function isAtBar(x: number, z: number): boolean {
  return x <= BAR.x1 + 1.7 && x >= BAR.x1 - 0.2 && z >= BAR.z0 - 0.5 && z <= BAR.z1 + 0.5;
}

/** True when a point is on the stage (or its steps), where the floor is raised. */
export function onStage(x: number, z: number): boolean {
  return x >= STAGE.x0 && x <= STAGE.x1 && z >= STAGE.z0 && z <= STAGE.z1;
}

/**
 * Height of the floor at (x, z): 0 on the main floor, the stage height on the
 * stage, and in between on its steps; outside, the fire deck and its steps.
 * Used to stand other people on the stage and the deck.
 */
export function floorHeightAt(x: number, z: number): number {
  if (x > ROOM.halfWidth) return terraceHeightAt(x, z);
  if (x < STAGE.x0 || x > STAGE.x1) return 0;
  if (z >= STAGE.z0 && z <= STAGE.z1) return STAGE.height;
  const steps = STEP_DEPTH * 2;
  if (z > STAGE.z1 && z < STAGE.z1 + steps) return STAGE.height * (1 - (z - STAGE.z1) / steps);
  return 0;
}

