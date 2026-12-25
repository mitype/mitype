// Where the games are in the games wing, and how each one is played. Pure
// data (no three.js), shared by the furniture, the colliders, the cameras
// and the multiplayer code.
//
// Plan of the wing (z from 9 to the door at 21), facing the door:
//
//   [ bowling lanes ]   chess  checkers      pool table      [ darts ]
//   [ along the left]   tables  tables                       [right wall]
//   [ wall          ]   booth        door        booth

import { ROOM } from '../lobbyMath';
import { LANE } from './bowlingPhysics';
import { THROW_SPOTS, type YardKind } from './yardPhysics';

export type GameKind = 'chess' | 'checkers' | 'pool' | 'darts' | 'bowling' | YardKind;

export const GAME_NAMES: Record<GameKind, string> = {
  chess: 'Chess',
  checkers: 'Checkers',
  pool: 'Pool',
  darts: 'Darts',
  bowling: 'Bowling',
  pong: 'Trashcan pong',
  cornhole: 'Cornhole',
  horseshoes: 'Horseshoes',
};

/** A camera position and the point it looks at. */
export interface View { px: number; py: number; pz: number; tx: number; ty: number; tz: number; /** How much is in the picture, bottom to top (degrees). Left out: the usual. */ fov?: number }

/** Where a player is while playing: their body, and what they see. */
export interface Spot {
  x: number;
  z: number;
  /** Body facing (yaw). */
  r: number;
  /** Seat height when sitting, or null when standing. */
  seat: number | null;
  view: View;
}

export interface Station {
  id: string;
  kind: GameKind;
  label: string;
  /** Centre of the game (table, board or lane). */
  x: number;
  z: number;
  /** How close you need to be to play or watch. */
  reach: number;
  /** How many people can play at once. */
  maxPlayers: number;
  /** One spot per player seat (some games share one spot and take turns). */
  spots: Spot[];
  /** Where watchers look from. */
  watch: View;
}

// --- board games -------------------------------------------------------------

export const BOARD_TABLE = { size: 0.8, height: 0.74, chairOffset: 0.78, chairSeat: 0.46 } as const;
export const BOARD_SQUARE = 0.06; // 8 squares = 0.48 m board

function boardStation(id: string, kind: 'chess' | 'checkers', x: number, z: number, label: string): Station {
  const eye = BOARD_TABLE.chairSeat + 0.72;
  // Player 0 sits on the -x side, player 1 on the +x side, facing each other.
  const spot = (side: number): Spot => ({
    x: x + side * BOARD_TABLE.chairOffset,
    z,
    r: side < 0 ? Math.PI / 2 : -Math.PI / 2,
    seat: BOARD_TABLE.chairSeat,
    view: { px: x + side * 0.5, py: eye + 0.06, pz: z, tx: x + side * 0.02, ty: BOARD_TABLE.height, tz: z },
  });
  return {
    id, kind, label, x, z, reach: 1.7, maxPlayers: 2,
    spots: [spot(-1), spot(1)],
    watch: { px: x, py: 1.75, pz: z + 0.9, tx: x, ty: BOARD_TABLE.height, tz: z },
  };
}

// --- pool --------------------------------------------------------------------

export const POOL_TABLE_POS = { x: 4.4, z: 14.6, height: 0.78 } as const;

// --- darts -------------------------------------------------------------------

/** Dartboards hang on a panel on the right wall. Bull at regulation height. */
export const DART_BULL_Y = 1.73;
export const DART_THROW_DISTANCE = 2.37;
export const DART_WALL_X = ROOM.halfWidth - 0.08;
export const DART_BOARD_ZS = [13.2, 16.2];
/** The dark wall panel the boards hang on (the glass stops either side). */
export const DART_PANEL = { z0: 11.6, z1: 17.8 } as const;

function dartsStation(i: number): Station {
  const z = DART_BOARD_ZS[i];
  const standX = DART_WALL_X - DART_THROW_DISTANCE - 0.15;
  const spot: Spot = {
    x: standX, z, r: Math.PI / 2, seat: null,
    // Closer than the throw line, so the board fills more of the screen.
    view: { px: DART_WALL_X - 1.15, py: 1.7, pz: z, tx: DART_WALL_X, ty: DART_BULL_Y - 0.03, tz: z },
  };
  return {
    id: `darts-${i + 1}`, kind: 'darts', label: `Darts ${i + 1}`, x: standX + 0.6, z, reach: 1.9, maxPlayers: 2,
    spots: [spot, { ...spot, z: z + 0.7, view: spot.view }],
    watch: { px: standX - 0.8, py: 1.7, pz: z + 1.6, tx: DART_WALL_X, ty: DART_BULL_Y, tz: z },
  };
}

// --- bowling -----------------------------------------------------------------

/** Foul line of the lanes (bowlers stand on the door side and roll toward the club). */
export const LANE_FOUL_Z = 18.6;
/** Lane centres across the room. */
export const LANE_XS = [-10.6, -9.05];
export const LANE_TOTAL_WIDTH = LANE.width + LANE.gutter * 2;

function bowlingStation(i: number): Station {
  const x = LANE_XS[i];
  const spot: Spot = {
    x, z: LANE_FOUL_Z + 1.1, r: Math.PI, seat: null,
    view: { px: x, py: 1.55, pz: LANE_FOUL_Z + 1.2, tx: x, ty: 0.2, tz: LANE_FOUL_Z - 9 },
  };
  // Each player waits a step apart on the approach (they all see the same view).
  const offsets: Array<[number, number]> = [[0, 0], [0.45, 0.45], [-0.45, 0.45], [0, 0.85]];
  return {
    id: `lane-${i + 1}`, kind: 'bowling', label: `Lane ${i + 1}`, x, z: LANE_FOUL_Z + 0.9, reach: 1.6, maxPlayers: 4,
    spots: offsets.map(([ox, oz]) => ({ ...spot, x: x + ox, z: spot.z + oz })),
    watch: { px: x + 1.6, py: 1.8, pz: LANE_FOUL_Z + 1.9, tx: x, ty: 0.2, tz: LANE_FOUL_Z - 8 },
  };
}

function poolStation(): Station {
  const { x, z } = POOL_TABLE_POS;
  const view: View = { px: x + 1.6, py: 1.75, pz: z + 1.9, tx: x, ty: POOL_TABLE_POS.height, tz: z };
  const spot = (side: number): Spot => ({ x: x + side * 1.35, z: z + 0.6, r: side < 0 ? Math.PI / 2 : -Math.PI / 2, seat: null, view });
  return {
    id: 'pool-1', kind: 'pool', label: 'Pool', x, z, reach: 2.1, maxPlayers: 2,
    spots: [spot(-1), spot(1)],
    watch: { px: x - 1.8, py: 2.1, pz: z + 2.2, tx: x, ty: POOL_TABLE_POS.height, tz: z },
  };
}

// --- the terrace games ----------------------------------------------------------

/** Over your right shoulder, looking down the court. */
export const YARD_VIEWS: Record<YardKind, View[]> = {
  pong: [
    { px: 17.3, py: 2.35, pz: -3.1, tx: 16.35, ty: 1.0, tz: -14, fov: 38 },
    { px: 15.5, py: 2.35, pz: -20.85, tx: 16.45, ty: 1.0, tz: -10, fov: 38 },
  ],
  cornhole: [
    { px: 25.2, py: 1.98, pz: -9.12, tx: 25.0, ty: 0.86, tz: -17, fov: 42 },
    { px: 26.98, py: 1.98, pz: -9.12, tx: 25.75, ty: 0.86, tz: -17, fov: 42 },
  ],
  horseshoes: [
    { px: 35.95, py: 2.0, pz: -6.2, tx: 36.05, ty: 0.92, tz: -16.5, fov: 37 },
    { px: 38.75, py: 2.0, pz: -6.2, tx: 37.0, ty: 0.92, tz: -16.5, fov: 37 },
  ],
};
export const YARD_WATCH: Record<YardKind, View> = {
  pong: { px: 19.3, py: 2.4, pz: -2.6, tx: 16.6, ty: 1.0, tz: -9.4, fov: 50 },
  cornhole: { px: 29.6, py: 2.1, pz: -10.2, tx: 25.0, ty: 0.95, tz: -13.1, fov: 46 },
  horseshoes: { px: 31.6, py: 2.1, pz: -7.2, tx: 37.0, ty: 0.95, tz: -10.4, fov: 46 },
};
function yardStation(kind: YardKind, x: number, z: number, reach: number): Station {
  return {
    id: `${kind}-1`, kind, label: GAME_NAMES[kind], x, z, reach, maxPlayers: 2,
    spots: THROW_SPOTS[kind].map((s, i) => ({ ...s, seat: null, view: YARD_VIEWS[kind][i] })),
    watch: YARD_WATCH[kind],
  };
}

export const STATIONS: Station[] = [
  boardStation('chess-1', 'chess', -5.2, 12.2, 'Chess table 1'),
  boardStation('chess-2', 'chess', -5.2, 15.4, 'Chess table 2'),
  boardStation('checkers-1', 'checkers', -2.2, 12.2, 'Checkers table 1'),
  boardStation('checkers-2', 'checkers', -2.2, 15.4, 'Checkers table 2'),
  poolStation(),
  dartsStation(0),
  dartsStation(1),
  bowlingStation(0),
  bowlingStation(1),
  yardStation('pong', 16.4, -12, 5.7),
  yardStation('cornhole', 25.3, -15.2, 5),
  yardStation('horseshoes', 36.5, -14.4, 5.3),
];

/** The station you are close enough to use, if any. */
export function stationNear(x: number, z: number): Station | null {
  let best: Station | null = null;
  let bestD = Infinity;
  for (const s of STATIONS) {
    const d = Math.sqrt((s.x - x) * (s.x - x) + (s.z - z) * (s.z - z));
    if (d < s.reach && d < bestD) { best = s; bestD = d; }
  }
  return best;
}

// --- sectional booths ----------------------------------------------------------

/**
 * L shaped sectional sofas with a low table. Each run is a straight piece:
 * centre, length, and the direction its seats face.
 */
export interface SectionalRun { x: number; z: number; length: number; r: number }
export interface Booth { table: { x: number; z: number }; runs: SectionalRun[] }

export const SECTIONAL_DEPTH = 0.9;
export const SECTIONAL_SEAT = 0.46;

export const BOOTHS: Booth[] = [
  {
    // right front corner, by the door
    table: { x: 9.4, z: 18.9 },
    runs: [
      { x: 9.3, z: ROOM.front - 0.5, length: 3.6, r: Math.PI },
      { x: ROOM.halfWidth - 0.5, z: 18.6, length: 2.4, r: -Math.PI / 2 },
    ],
  },
  {
    // left of the door, leaving a wide walkway to the bowling lanes
    table: { x: -4.9, z: 18.9 },
    runs: [
      { x: -4.9, z: ROOM.front - 0.5, length: 3.6, r: Math.PI },
      { x: -6.75, z: 18.5, length: 2.0, r: Math.PI / 2 },
    ],
  },
];

/** Seat spots along the sectionals, a body width apart. */
export function boothSeats(): Array<{ id: string; x: number; z: number; r: number }> {
  const out: Array<{ id: string; x: number; z: number; r: number }> = [];
  BOOTHS.forEach((b, bi) => {
    b.runs.forEach((run, ri) => {
      const count = Math.max(1, Math.floor((run.length - 0.3) / 0.72));
      // The run's length lies across its facing direction.
      const ax = Math.cos(run.r);
      const az = -Math.sin(run.r);
      const fx = Math.sin(run.r);
      const fz = Math.cos(run.r);
      for (let k = 0; k < count; k++) {
        const off = (k - (count - 1) / 2) * 0.72;
        out.push({
          id: `booth-${bi}-${ri}-${k}`,
          x: run.x + ax * off + fx * 0.05,
          z: run.z + az * off + fz * 0.05,
          r: run.r,
        });
      }
    });
  });
  return out;
}
