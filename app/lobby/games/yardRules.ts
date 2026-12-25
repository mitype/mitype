// The rules of the three terrace games.
//
//   Trashcan pong  Two people behind their own six cans take turns. Put a ball
//                  in a can and it is out. First to clear the other side wins.
//   Cornhole       Four bags each, taking turns. In the hole is 3, on the board
//                  is 1, and only the difference counts. First to 15.
//   Horseshoes     Two shoes each. A ringer is 3 and cancels the other side's;
//                  the closest shoe within six inches is 1. First to 11.
//                  (Shorter than a tournament, so a game fits in a visit.)
//
// Each can be played alone for practice.

import { SHOE_NEAR, isRinger, shoeGap, type Bag, type Shoe } from './yardPhysics';

export const CORNHOLE_TO = 15;
export const HORSESHOES_TO = 11;
export const BAGS_EACH = 4;
export const SHOES_EACH = 2;

export interface PongState { /** The six cans each seat throws at. */ cans: boolean[][]; throws: number[]; turn: number; players: number; winner: number | null; message: string }
interface Rounds { score: number[]; thrown: number[]; turn: number; first: number; players: number; round: number; winner: number | null; message: string; /** The round is over: what lies there is picked up before the next throw. */ clear: boolean }
export interface CornholeState extends Rounds { bags: Bag[] }
export interface HorseshoeState extends Rounds { shoes: Shoe[] }

const fill = <T>(n: number, v: () => T) => Array.from({ length: n }, v);
const seats = (n: number) => (n > 1 ? 2 : 1);

export function newPong(players: number): PongState {
  const n = seats(players);
  return { cans: fill(n, () => fill(6, () => true)), throws: fill(n, () => 0), turn: 0, players: n, winner: null, message: '' };
}
export const canLeft = (s: PongState, seat: number) => s.cans[seat]?.filter(Boolean).length ?? 0;

export function afterBall(s: PongState, can: number | null): PongState {
  if (s.winner !== null) return s;
  const seat = s.turn;
  const cans = s.cans.map((c, i) => (i === seat && can !== null ? c.map((v, k) => v && k !== can) : c));
  const throws = s.throws.map((v, i) => (i === seat ? v + 1 : v));
  const left = cans[seat].filter(Boolean).length;
  const won = left === 0;
  const message = won ? (s.players === 1 ? `All six in ${throws[seat]} throws` : 'All six cans') : can !== null ? `In the can! ${left} to go` : 'Missed';
  return { ...s, cans, throws, turn: won ? seat : (seat + 1) % s.players, winner: won ? seat : null, message };
}

const newRounds = (players: number): Rounds => {
  const n = seats(players);
  return { score: fill(n, () => 0), thrown: fill(n, () => 0), turn: 0, first: 0, players: n, round: 1, winner: null, message: '', clear: false };
};
export const newCornhole = (players: number): CornholeState => ({ ...newRounds(players), bags: [] });
export const newHorseshoes = (players: number): HorseshoeState => ({ ...newRounds(players), shoes: [] });

/** Points for the bags lying there, before the two sides cancel out. */
export function bagPoints(bags: readonly Bag[], players: number): number[] {
  return fill(players, () => 0).map((_, seat) => bags.reduce((n, b) => n + (b.seat !== seat ? 0 : b.on === 'hole' ? 3 : b.on === 'board' ? 1 : 0), 0));
}

/** Points for the shoes lying there, cancelling as the real rules do. */
export function shoePoints(shoes: readonly Shoe[], players: number): number[] {
  const out = fill(players, () => 0);
  const ring = out.map((_, seat) => shoes.filter((s) => s.seat === seat && isRinger(s)).length);
  const near = shoes.filter((s) => !isRinger(s)).map((s) => ({ seat: s.seat, gap: shoeGap(s) })).filter((s) => s.gap <= SHOE_NEAR).sort((a, b) => a.gap - b.gap);
  if (players === 1) return [ring[0] * 3 + near.length];
  if (ring[0] !== ring[1]) out[ring[0] > ring[1] ? 0 : 1] += Math.abs(ring[0] - ring[1]) * 3;
  // the closest shoe, and the next one too if it is by the same person
  if (near.length) { const best = near[0].seat; for (const s of near) { if (s.seat !== best) break; out[best]++; } }
  return out;
}

const stop = (s: string) => (/[!.]$/.test(s) ? s : `${s}.`);
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
/** Whoever has thrown fewest goes next, starting with who goes first this round. */
function next(thrown: number[], first: number, each: number): number {
  if (thrown.length === 1) return 0;
  const second = 1 - first;
  return thrown[first] <= thrown[second] && thrown[first] < each ? first : second;
}

function finish<S extends Rounds>(s: S, seat: number, each: number, to: number, message: string, count: () => number[]): S {
  const thrown = s.thrown.map((v, i) => (i === seat ? v + 1 : v));
  if (thrown.some((v) => v < each)) return { ...s, thrown, turn: next(thrown, s.first, each), message, clear: false };
  const got = count();
  const gain = s.players === 1 ? got : got.map((v, i) => Math.max(0, v - got[1 - i]));
  const score = s.score.map((v, i) => v + gain[i]);
  const best = gain.findIndex((v) => v > 0);
  const winner = score.findIndex((v, i) => v >= to && (s.players === 1 || v > score[1 - i]));
  const said = winner >= 0 && s.players === 1 ? `${score[0]} points in ${s.round} rounds` : best < 0 ? `${stop(message)} No points this round` : `${stop(message)} Round ${s.round}: ${points(gain[best])}`;
  const first = s.players === 1 ? 0 : best < 0 ? s.first : best;
  return { ...s, score, thrown: thrown.map(() => 0), first, turn: winner >= 0 ? winner : first, round: winner >= 0 ? s.round : s.round + 1, winner: winner >= 0 ? winner : null, message: said, clear: true };
}

export function afterBag(s: CornholeState, bags: Bag[]): CornholeState {
  if (s.winner !== null) return s;
  const last = bags[bags.length - 1];
  const more = bags.filter((b) => b.on === 'hole').length - s.bags.filter((b) => b.on === 'hole' && !s.clear).length;
  const message = last?.on === 'hole' ? (more > 1 ? `${more} in the hole!` : 'In the hole!') : more > 0 ? 'Pushed one in!' : last?.on === 'board' ? 'On the board' : 'Off the board';
  return { ...finish(s, s.turn, BAGS_EACH, CORNHOLE_TO, message, () => bagPoints(bags, s.players)), bags };
}

export function afterShoe(s: HorseshoeState, shoes: Shoe[]): HorseshoeState {
  if (s.winner !== null) return s;
  const last = shoes[shoes.length - 1];
  const message = last && isRinger(last) ? 'Ringer!' : last && shoeGap(last) <= SHOE_NEAR ? 'Close one' : 'Wide';
  return { ...finish(s, s.turn, SHOES_EACH, HORSESHOES_TO, message, () => shoePoints(shoes, s.players)), shoes };
}

/** What is lying there when the next throw is made. */
export const lying = <T>(clear: boolean, list: T[]): T[] => (clear ? [] : list);

/** The turn of someone who has left: their throws this round are given up. */
export const skipPong = (s: PongState): PongState | null => (s.players < 2 ? null : { ...s, turn: 1 - s.turn, message: 'Turn skipped' });
export function skipRounds<S extends CornholeState | HorseshoeState>(s: S): S | null {
  if (s.players < 2) return null;
  const empty = 'bags' in s ? { bags: lying(s.clear, s.bags) } : { shoes: lying(s.clear, s.shoes) };
  const count = () => ('bags' in s ? bagPoints(lying(s.clear, s.bags), s.players) : shoePoints(lying(s.clear, s.shoes), s.players));
  return { ...finish(s, s.turn, 'bags' in s ? BAGS_EACH : SHOES_EACH, 'bags' in s ? CORNHOLE_TO : HORSESHOES_TO, 'Turn skipped', count), ...empty };
}
