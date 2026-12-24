// Where everything sits outside, on the terrace beyond the garden door. Pure
// data and math (no three.js), so the same numbers drive the scenery, the
// colliders, the seats and the walking limits.
//
// Plan view, metres. The club's right wall is x = 12; stepping out of the
// door you face +x, with the fire deck ahead on your left and the string
// light lounge on your right.
//
//   x = 12 (club wall)                                   x = 27 (fence)
//   +-------- fence -------------------------------------+ z = -8.8
//   |  lawn (games later)        | planter | fire deck    |
//   |                            |         | (raised)     |
//   |=== hedge ==================|===  floating steps  ===|
//   door ---------- stone path ----------- court          |
//   |                      hedge |                        |
//   |  string light lounge       | bed     | court  | bed |
//   |  (sectional, table)        | (trees) |        |     |
//   +-------- fence and roses ------------- gate ---------+ z = +8.8
//                                    (boardwalk starts here)

import type { Box, Spot } from './clubLayout';

/** The opening in the club's right wall. */
export const GARDEN_DOOR = { x: 12, z0: -1.1, z1: 1.1, height: 2.75 } as const;

/** The whole terrace, inside its fence. */
export const TERRACE = { x0: 12.15, x1: 27, z0: -8.8, z1: 8.8, fence: 2.2 } as const;

/** The raised deck with the fire bowl. */
export const DECK = { x0: 20.2, x1: 26.75, z0: -8.55, z1: -2, height: 0.3 } as const;
/** Two floating slabs lead up to it from the stone court. */
export const DECK_STEPS = { x0: 22.2, x1: 24.6, depth: 0.75, count: 2 } as const;
export const FIRE = { x: 23.5, z: -5.25, r: 0.62, h: 0.42 } as const;

/** L shaped slatted bench around the back of the deck. */
export const DECK_BENCHES = {
  back: { x: 24.0, z: -7.95, length: 5.0, r: 0 },
  side: { x: 26.15, z: -5.3, length: 4.4, r: -Math.PI / 2 },
  depth: 0.62, seat: 0.45,
} as const;

/** White capped planters that frame the deck. */
export const DECK_PLANTERS: Box[] = [
  { x: 19.75, z: -4.95, w: 0.9, d: 7.2, h: 0.46 },
  { x: 21.1, z: -1.8, w: 1.8, d: 0.9, h: 0.46 },
  { x: 25.8, z: -1.6, w: 1.9, d: 0.8, h: 0.46 },
];

/** The cream sectional under the string lights, and its low wood table. */
export const SECTIONAL = {
  long: { x: 16.35, z: 7.55, length: 4.1, r: Math.PI },
  short: { x: 13.85, z: 5.55, length: 2.6, r: Math.PI / 2 },
  depth: 0.95, seat: 0.46,
} as const;
export const LOUNGE_TABLE: Box = { x: 16.45, z: 5.35, w: 1.5, d: 0.85, h: 0.4 };

/** Clipped box hedges along the path. */
export const HEDGES: Box[] = [
  { x: 17.3, z: -1.72, w: 3.6, d: 0.5, h: 0.62 },
  { x: 19.75, z: 1.72, w: 2.2, d: 0.5, h: 0.62 },
  { x: 20.78, z: 5.0, w: 0.5, d: 6.05, h: 0.62 },
  { x: 25.25, z: 3.75, w: 0.5, d: 8.4, h: 0.62 },
];
/** Planted beds behind the hedges (nobody walks here). */
export const BEDS: Box[] = [
  { x: 19.5, z: 5.1, w: 2.1, d: 7, h: 1 },
  { x: 26.2, z: 3.75, w: 1.5, d: 9.6, h: 1 },
];
export const BED_TREES: Array<{ x: number; z: number }> = [{ x: 19.55, z: 3.1 }, { x: 19.55, z: 5.5 }, { x: 19.55, z: 7.8 }];
/** The big shade tree at the corner of the deck, holding up the hanging orbs. */
export const SHADE_TREE = { x: 20.75, z: -7.7, r: 0.36 } as const;
export const POSTS: Array<{ x: number; z: number }> = [{ x: 18.7, z: -2.35 }, { x: 18.55, z: 2.2 }, { x: 18.55, z: 8.35 }, { x: 25.25, z: -0.55 }, { x: 19.0, z: -8.45 }];
export const LANTERNS: Array<{ x: number; z: number; s: number }> = [
  { x: 13.0, z: -1.65, s: 1 }, { x: 13.0, z: 1.65, s: 1 }, { x: 18.35, z: 3.3, s: 1 }, { x: 18.25, z: 3.75, s: 0.7 },
  { x: 14.0, z: 7.5, s: 0.85 }, { x: 21.5, z: 8.2, s: 1 }, { x: 24.6, z: 8.2, s: 1 },
];
/** The arched gate where the boardwalk will begin. */
export const GATE = { x: 23, z: 8.8, w: 2.6, h: 2.5 } as const;

/** Where people sit outside. Heights are from the club floor, like every other seat. */
export const TERRACE_SEATS: Array<Spot & { id: string; height: number; exitX: number; exitZ: number }> = [
  ...[-1.5, -0.55, 0.4, 1.35].map((o, i) => ({ id: `fire-back-${i}`, x: DECK_BENCHES.back.x - 0.35 + o, z: DECK_BENCHES.back.z + 0.06, r: 0, height: DECK.height + DECK_BENCHES.seat, exitX: DECK_BENCHES.back.x - 0.35 + o, exitZ: -7.05 })),
  ...[-0.75, 0.2, 1.15].map((o, i) => ({ id: `fire-side-${i}`, x: DECK_BENCHES.side.x - 0.06, z: DECK_BENCHES.side.z + o, r: -Math.PI / 2, height: DECK.height + DECK_BENCHES.seat, exitX: 25.2, exitZ: DECK_BENCHES.side.z + o })),
  ...[-0.85, 0, 0.85].map((o, i) => ({ id: `lounge-long-${i}`, x: 16.75 + o, z: SECTIONAL.long.z - 0.2, r: Math.PI, height: SECTIONAL.seat, exitX: 16.75 + o, exitZ: 6.45 })),
  ...[-0.45, 0.4].map((o, i) => ({ id: `lounge-short-${i}`, x: SECTIONAL.short.x + 0.2, z: SECTIONAL.short.z - 0.1 + o, r: Math.PI / 2, height: SECTIONAL.seat, exitX: 15.0, exitZ: SECTIONAL.short.z - 0.1 + o })),
];

const inBox = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

/** Height of the ground outside: the deck, its steps, or 0. */
export function terraceHeightAt(x: number, z: number): number {
  if (inBox(x, z, DECK.x0, DECK.x1, DECK.z0, DECK.z1)) return DECK.height;
  const run = DECK_STEPS.depth * DECK_STEPS.count;
  if (inBox(x, z, DECK_STEPS.x0, DECK_STEPS.x1, DECK.z1, DECK.z1 + run)) return DECK.height * (1 - (z - DECK.z1) / run);
  return 0;
}

// --- finding the way --------------------------------------------------------
// Tapping a spot walks you there in a straight line, which is fine inside one
// open area. Between areas you have to go through the door, round the hedges
// or up the steps, so these are the corners to walk round.

type Area = 'club' | 'patio' | 'lawn' | 'court' | 'deck';
export interface Step { x: number; z: number }

function areaAt(x: number, z: number): Area {
  if (x < 12.2) return 'club';
  if (inBox(x, z, DECK.x0, DECK.x1, DECK.z0, DECK.z1 + 0.1)) return 'deck';
  if (x < 19.4 && z < -1.5) return 'lawn';
  return x >= 20.95 ? 'court' : 'patio';
}

/** Each area's way toward the patio, which touches all the others. */
const TO_PATIO: Record<Exclude<Area, 'patio'>, { next: Area; steps: Step[] }> = {
  club: { next: 'patio', steps: [{ x: 11, z: 0 }, { x: 13.3, z: 0 }] },
  lawn: { next: 'patio', steps: [{ x: 14, z: -2.4 }, { x: 14, z: -0.6 }] },
  court: { next: 'patio', steps: [{ x: 22, z: 0.1 }, { x: 18, z: 0 }] },
  deck: { next: 'court', steps: [{ x: 23.4, z: -2.5 }, { x: 23.4, z: 0 }] },
};

function chain(a: Area): Area[] {
  const out: Area[] = [a];
  let at = a;
  while (at !== 'patio') { at = TO_PATIO[at].next; out.push(at); }
  return out;
}

/** From deep inside the club (the games side) to the garden door, round the furniture. */
const CLUB_TO_DOOR: Step[] = [{ x: 0.3, z: 9 }, { x: 2.9, z: 6.8 }, { x: 3.2, z: -0.9 }, { x: 6.5, z: -0.6 }];
const DOOR_TO_LANES: Step[] = [{ x: 0.3, z: 16.9 }, { x: -7.9, z: 16.9 }];

/** The corners to walk round from one spot to another (empty when it is a straight walk). */
export function walkRoute(x: number, z: number, tx: number, tz: number): Step[] {
  const from = areaAt(x, z);
  const to = areaAt(tx, tz);
  const out: Step[] = [];
  // between the two sofas: past the end of the table
  const long = (px: number, pz: number) => areaAt(px, pz) === 'patio' && pz > 5.9;
  const short = (px: number, pz: number) => areaAt(px, pz) === 'patio' && pz > 3.9 && pz <= 5.9 && px < 15.6;
  if ((long(x, z) && short(tx, tz)) || (short(x, z) && long(tx, tz))) return [{ x: 15, z: 6.4 }];
  // leaving a seat behind the fire bowl
  if (from === 'deck' && z < FIRE.z - 0.4 && (to !== 'deck' || (tz > FIRE.z + 0.4 && !(tx > 24.6 && x < FIRE.x + 0.2)))) {
    const west = to === 'deck' ? tx < FIRE.x : x < FIRE.x;
    if (west !== x < FIRE.x) out.push({ x: west ? 22.5 : 24.6, z: -6.95 });
    out.push({ x: west ? FIRE.x - 1.35 : FIRE.x + 1.35, z: FIRE.z });
  }
  if (from === 'patio' && z > 5.9 && !(to === 'patio' && tz > 5.9)) out.push({ x: 17.8, z: 6.4 }, { x: 17.8, z: 4.4 });
  else if (from === 'patio' && z > 3.9 && x < 15.6 && !(to === 'patio' && tz > 3.9)) out.push({ x: 15.0, z: 3.6 });
  if (from !== to) {
    if (from === 'club') out.push(...CLUB_TO_DOOR.filter((_, i) => (z > 9.5 ? true : z > 4.8 ? i > 0 : i > 2 && x < 5)));
    const up = chain(from);
    const down = chain(to);
    const meet = up.find((a) => down.includes(a)) ?? 'patio';
    for (const a of up) { if (a === meet || a === 'patio') break; out.push(...TO_PATIO[a].steps); }
    const back: Step[] = [];
    for (const a of down) { if (a === meet || a === 'patio') break; back.push(...TO_PATIO[a].steps); }
    out.push(...back.reverse());
    if (to === 'club') {
      if (tz > 4.8) out.push(...[...CLUB_TO_DOOR].reverse());
      if (tz > 14 && tx < -7) out.push(...DOOR_TO_LANES);
    }
  }
  // from the back bench across to the side bench
  if (from === 'deck' && to === 'deck' && z < FIRE.z - 0.4 && x < FIRE.x + 0.2 && tx > 24.6) out.push({ x: 24.6, z: -6.95 });
  // round the fire bowl, on the side nearer the seat
  if (to === 'deck' && tz < FIRE.z + 0.6 && (from !== 'deck' || z > FIRE.z)) {
    if (tx > 24.6) out.push({ x: 24.85, z: -3.6 });
    else {
      const west = from === 'deck' ? x < FIRE.x : tx < FIRE.x + 0.2;
      out.push({ x: west ? FIRE.x - 1.35 : FIRE.x + 1.35, z: FIRE.z });
      if (west !== tx < FIRE.x + 0.2) out.push({ x: west ? 22.5 : 24.6, z: -6.95 });
    }
  }
  // round the lounge table, to the long sofa behind it
  if (to === 'patio' && tz > 5.9 && !(from === 'patio' && z > 5.9)) out.push({ x: 17.8, z: 4.4 }, { x: 17.8, z: 6.4 });
  else if (to === 'patio' && tz > 3.9 && tx < 15.6 && !(from === 'patio' && z > 3.9)) out.push({ x: 15.0, z: 3.6 });
  return out;
}

/** The strings of bulbs: from (x, y, z) to (x, y, z), and how far they sag. */
export const STRINGS: Array<{ a: [number, number, number]; b: [number, number, number]; sag: number }> = [
  // fanned over the lounge and the path, from the club's eave to the posts
  { a: [12.95, 4.05, -6.6], b: [18.7, 3.5, -2.35], sag: 0.5 },
  { a: [12.95, 4.05, -3.2], b: [18.7, 3.5, -2.35], sag: 0.45 },
  { a: [12.95, 4.05, -0.9], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.05, 1.2], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.05, 3.0], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.05, 3.9], b: [18.55, 3.5, 8.35], sag: 0.55 },
  { a: [12.95, 4.05, 5.7], b: [18.55, 3.5, 8.35], sag: 0.5 },
  { a: [12.95, 4.05, 7.4], b: [18.55, 3.5, 8.35], sag: 0.5 },
  { a: [12.95, 4.05, 8.4], b: [18.55, 3.5, 2.2], sag: 0.6 },
  { a: [12.95, 4.05, 2.2], b: [18.55, 3.5, 8.35], sag: 0.6 },
  { a: [18.55, 3.5, 2.2], b: [18.55, 3.5, 8.35], sag: 0.5 },
  { a: [18.7, 3.5, -2.35], b: [18.55, 3.5, 2.2], sag: 0.4 },
  // across the court to the gate and the deck
  { a: [18.55, 3.5, 2.2], b: [25.25, 3.5, -0.55], sag: 0.55 },
  { a: [18.55, 3.5, 8.35], b: [25.25, 3.5, -0.55], sag: 0.7 },
  { a: [18.7, 3.5, -2.35], b: [25.25, 3.5, -0.55], sag: 0.55 },
  { a: [18.7, 3.5, -2.35], b: [19.0, 3.5, -8.45], sag: 0.45 },
];
