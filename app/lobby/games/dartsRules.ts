// Darts: board scoring and a game of 301, for the lobby. Pure functions.
//
// Board coordinates are metres from the bull, x to the right and y up, as
// you face the board. Sizes are those of a standard board.

export const DART_RINGS = {
  bull: 0.00635,        // inner bull (50)
  outerBull: 0.0159,    // outer bull (25)
  tripleIn: 0.099,
  tripleOut: 0.107,
  doubleIn: 0.162,
  doubleOut: 0.170,     // edge of the scoring area
  board: 0.2255,        // edge of the whole board
} as const;

/** Numbers clockwise from the top. */
export const DART_NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export interface DartHit { x: number; y: number; score: number; label: string }

/** What a dart at (x, y) scores, and a short label like "T20" or "Bull". */
export function scoreDart(x: number, y: number): { score: number; label: string } {
  const r = Math.hypot(x, y);
  if (r <= DART_RINGS.bull) return { score: 50, label: 'Bull' };
  if (r <= DART_RINGS.outerBull) return { score: 25, label: '25' };
  if (r > DART_RINGS.doubleOut) return { score: 0, label: 'Miss' };
  // Angle clockwise from straight up, in degrees, 0 to 360.
  let deg = (Math.atan2(x, y) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const n = DART_NUMBERS[Math.floor(((deg + 9) % 360) / 18)];
  if (r >= DART_RINGS.doubleIn) return { score: n * 2, label: `D${n}` };
  if (r >= DART_RINGS.tripleIn && r <= DART_RINGS.tripleOut) return { score: n * 3, label: `T${n}` };
  return { score: n, label: String(n) };
}

export interface DartsState {
  /** Points left for each player (starts at 301). */
  scores: number[];
  turn: number;
  /** Darts thrown so far this turn (0 to 2). */
  dart: number;
  /** Score at the start of this turn, to go back to on a bust. */
  turnStart: number;
  /** This turn's darts, for drawing them in the board. */
  hits: DartHit[];
  winner: number | null;
  /** Shown after a turn: "Bust" or the turn total. */
  message: string;
}

export const DARTS_START = 301;

export function newDartsGame(players: number): DartsState {
  const n = Math.max(1, Math.min(2, players));
  return { scores: new Array(n).fill(DARTS_START), turn: 0, dart: 0, turnStart: DARTS_START, hits: [], winner: null, message: '' };
}

/**
 * Adds one dart. Going below zero is a bust: the score goes back to where the
 * turn started and the turn passes. Landing on exactly zero wins.
 */
export function throwDart(s: DartsState, x: number, y: number): DartsState {
  if (s.winner !== null) return s;
  const { score, label } = scoreDart(x, y);
  const hits = s.dart === 0 ? [] : s.hits.slice();
  hits.push({ x, y, score, label });
  const scores = s.scores.slice();
  const turnStart = s.dart === 0 ? scores[s.turn] : s.turnStart;
  const left = scores[s.turn] - score;
  const passTurn = (msg: string, sc: number[]): DartsState => ({
    scores: sc, turn: (s.turn + 1) % sc.length, dart: 0, turnStart: sc[(s.turn + 1) % sc.length], hits, winner: null, message: msg,
  });
  if (left < 0) {
    scores[s.turn] = turnStart;
    return passTurn('Bust', scores);
  }
  scores[s.turn] = left;
  if (left === 0) return { scores, turn: s.turn, dart: s.dart + 1, turnStart, hits, winner: s.turn, message: 'Game shot' };
  if (s.dart === 2) return passTurn(`${turnStart - left} scored`, scores);
  return { scores, turn: s.turn, dart: s.dart + 1, turnStart, hits, winner: null, message: '' };
}

/** A normally distributed random number (mean 0, spread 1), for throw wobble. */
export function gaussian(rand: () => number = Math.random): number {
  const u = Math.max(1e-9, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
