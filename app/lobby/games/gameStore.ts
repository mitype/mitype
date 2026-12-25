// The shared state of every game table, kept in step between everyone in the
// lobby over the lobby's Realtime channel (broadcast "game" messages). No
// database: the people at a table hold its state and share it with anyone
// who arrives.
//
// Each table has a sequence number. Whoever changes a table bumps it and
// broadcasts the whole table (they are small). Everyone keeps the copy with
// the highest number (ties go to the lower sender id), so all screens agree.
// Only people at a table (or someone joining it) may change it.

import { STATIONS, type GameKind, type Station } from './stations';
import { newChessGame, type ChessState } from './chessRules';
import { newCheckersGame, type CheckersState } from './checkersRules';
import { newDartsGame, type DartsState } from './dartsRules';
import { newBowlingGame, rollBall, type BowlingState } from './bowlingRules';
import { newPoolGame, type PoolState, type Shot } from './poolGame';
import type { Throw } from './bowlingPhysics';
import { isYard, type Bag, type Shoe, type TossAim, type YardKind } from './yardPhysics';
import { newCornhole, newHorseshoes, newPong, skipPong, skipRounds, type CornholeState, type HorseshoeState, type PongState } from './yardRules';

/** The practice opponent for chess and checkers. */
export const HOUSE = 'house';

/** A throw on the terrace: everyone plays out the same one from these. `was`: what the score line said before it. */
export interface Toss<B> { n: number; seat: number; aim: TossAim; before: B; was: number[]; someone: boolean }

export type YardData =
  | { kind: 'pong'; s: PongState; toss: Toss<boolean[]> | null }
  | { kind: 'cornhole'; s: CornholeState; toss: Toss<Bag[]> | null }
  | { kind: 'horseshoes'; s: HorseshoeState; toss: Toss<Shoe[]> | null };

export type GameData =
  | YardData
  | { kind: 'chess'; s: ChessState }
  | { kind: 'checkers'; s: CheckersState }
  | { kind: 'pool'; s: PoolState; shot: { n: number; before: number[]; params: Shot } | null }
  | { kind: 'darts'; s: DartsState; dart: { n: number; x: number; y: number } | null }
  | { kind: 'bowling'; s: BowlingState; ball: { n: number; standing: boolean[]; params: Throw } | null };

export interface TableState {
  id: string;
  kind: GameKind;
  /** Player ids by seat; '' for an empty seat. */
  players: string[];
  game: GameData | null;
  seq: number;
  by: string;
}

export type Tables = Readonly<Record<string, TableState>>;

const byId = new Map(STATIONS.map((s) => [s.id, s]));
export const stationById = (id: string): Station | undefined => byId.get(id);

export function emptyTable(station: Station): TableState {
  return { id: station.id, kind: station.kind, players: new Array(station.maxPlayers).fill(''), game: null, seq: 0, by: '' };
}

/** A fresh game for the people seated now. */
export function newGameFor(kind: GameKind, players: number): GameData {
  switch (kind) {
    case 'chess': return { kind, s: newChessGame() };
    case 'checkers': return { kind, s: newCheckersGame() };
    case 'pool': return { kind, s: newPoolGame(players), shot: null };
    case 'darts': return { kind, s: newDartsGame(players), dart: null };
    case 'bowling': return { kind, s: newBowlingGame(players), ball: null };
    case 'pong': return { kind, s: newPong(players), toss: null };
    case 'cornhole': return { kind, s: newCornhole(players), toss: null };
    case 'horseshoes': return { kind, s: newHorseshoes(players), toss: null };
  }
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000;
const nums = (v: unknown, most: number) => Array.isArray(v) && v.length > 0 && v.length <= most && v.every(num);
const flags = (v: unknown) => Array.isArray(v) && v.length === 6 && v.every((b) => typeof b === 'boolean');
const list = (v: unknown, most: number, ok: (o: Record<string, unknown>) => boolean) => Array.isArray(v) && v.length <= most && v.every((o) => !!o && typeof o === 'object' && ok(o as Record<string, unknown>));
const rests = (o: Record<string, unknown>) => (o.seat === 0 || o.seat === 1) && num(o.x) && num(o.z) && num(o.yaw) && num(o.up);
const bagOk = (o: Record<string, unknown>) => rests(o) && (o.on === 'board' || o.on === 'ground' || o.on === 'hole');
function yardValid(kind: YardKind, g: Record<string, unknown>, s: Record<string, unknown>): boolean {
  if ((s.players !== 1 && s.players !== 2) || (s.turn !== 0 && s.turn !== 1) || (s.turn as number) >= (s.players as number) || typeof s.message !== 'string') return false;
  if (s.winner !== null && s.winner !== 0 && s.winner !== 1) return false;
  const lies = (v: unknown) => (kind === 'pong' ? flags(v) : kind === 'cornhole' ? list(v, 8, bagOk) : list(v, 4, rests));
  if (kind === 'pong') { if (!Array.isArray(s.cans) || s.cans.length !== s.players || !s.cans.every(flags) || !nums(s.throws, 2)) return false; }
  else if (!nums(s.score, 2) || !nums(s.thrown, 2) || !num(s.round) || typeof s.clear !== 'boolean' || !lies(kind === 'cornhole' ? s.bags : s.shoes)) return false;
  if (g.toss === null) return true;
  const t = g.toss as Record<string, unknown> | undefined;
  const a = t?.aim as Record<string, unknown> | undefined;
  return !!t && num(t.n) && (t.seat === 0 || t.seat === 1) && !!a && num(a.x) && num(a.z) && num(a.spin) && nums(t.was, 2) && lies(t.before);
}

/** Rough shape checks on anything received, so a bad message cannot break a screen. */
function looksValid(t: unknown): t is TableState {
  if (!t || typeof t !== 'object') return false;
  const o = t as Record<string, unknown>;
  const station = typeof o.id === 'string' ? byId.get(o.id) : undefined;
  if (!station || o.kind !== station.kind) return false;
  if (!Array.isArray(o.players) || o.players.length !== station.maxPlayers) return false;
  if (!o.players.every((p) => typeof p === 'string' && p.length < 80)) return false;
  if (typeof o.seq !== 'number' || !Number.isFinite(o.seq) || typeof o.by !== 'string') return false;
  if (o.game !== null) {
    const g = o.game as Record<string, unknown> | undefined;
    if (!g || typeof g !== 'object' || g.kind !== station.kind || !g.s || typeof g.s !== 'object') return false;
    const s = g.s as Record<string, unknown>;
    if ((station.kind === 'chess' || station.kind === 'checkers') && (!Array.isArray(s.board) || s.board.length !== 64)) return false;
    if (station.kind === 'pool' && (!Array.isArray(s.balls) || s.balls.length !== 48)) return false;
    if (station.kind === 'darts' && !Array.isArray(s.scores)) return false;
    if (isYard(station.kind) && !yardValid(station.kind, g, s)) return false;
    if (station.kind === 'bowling' && (!Array.isArray(s.rolls) || !Array.isArray(s.standing))) return false;
  }
  return true;
}

export class GameStore {
  private tables: Tables = {};
  private readonly listeners = new Set<() => void>();
  private send: (m: Record<string, unknown>) => void = () => {};
  private present = new Set<string>();

  readonly me: string;

  constructor(me: string) {
    this.me = me;
    for (const s of STATIONS) (this.tables as Record<string, TableState>)[s.id] = emptyTable(s);
    this.present.add(me);
  }

  // --- for React (useSyncExternalStore) ---
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getSnapshot = (): Tables => this.tables;

  private emit() {
    for (const fn of this.listeners) fn();
  }

  private put(t: TableState) {
    this.tables = { ...this.tables, [t.id]: t };
    this.emit();
  }

  setSender(send: (m: Record<string, unknown>) => void) {
    this.send = send;
  }

  /** Who is in the room right now (other people's ids). */
  setPresent(ids: Iterable<string>) {
    this.present = new Set([this.me, ...ids]);
    this.emit();
  }

  /** A player counts if they are still in the room (the house counts while its host is). */
  isHere(id: string, table?: TableState): boolean {
    if (!id) return false;
    if (id === HOUSE) return !!table && table.players.some((p) => p !== HOUSE && this.present.has(p));
    return this.present.has(id);
  }

  /** Seats with anyone gone from the room shown as empty. */
  seatsOf(t: TableState): string[] {
    return t.players.map((p) => (this.isHere(p, t) ? p : ''));
  }

  /** Ask everyone for the tables they know (on arriving). */
  hello() {
    this.send({ t: 'hello' });
  }

  receive = (msg: Record<string, unknown>, from: string) => {
    if (msg.t === 'hello') {
      // Share any table I am part of, so the newcomer sees games in progress.
      for (const t of Object.values(this.tables)) {
        if (t.seq > 0 && t.players.includes(this.me)) this.send({ t: 'state', table: t });
      }
      return;
    }
    if (msg.t !== 'state' || !looksValid(msg.table)) return;
    const incoming = msg.table;
    if (incoming.by !== from) return;
    const cur = this.tables[incoming.id];
    // Only people at the table (before or after the change) may change it.
    if (!incoming.players.includes(from) && !(cur?.players.includes(from))) return;
    if (cur && (incoming.seq < cur.seq || (incoming.seq === cur.seq && incoming.by >= cur.by))) return;
    this.put(incoming);
  };

  /** Applies a change to a table and shares it. Returns false if nothing changed. */
  change(id: string, edit: (t: TableState) => TableState | null): boolean {
    const cur = this.tables[id];
    if (!cur) return false;
    const next = edit(cur);
    if (!next) return false;
    const out: TableState = { ...next, seq: cur.seq + 1, by: this.me };
    this.put(out);
    this.send({ t: 'state', table: out });
    return true;
  }

  /** Takes the first empty seat (or one whose player has left). Returns the seat, or -1. */
  join(id: string): number {
    const cur = this.tables[id];
    if (!cur) return -1;
    const mine = cur.players.indexOf(this.me);
    if (mine >= 0) return mine;
    const seats = this.seatsOf(cur);
    const free = seats.findIndex((p) => p === '' || p === HOUSE);
    if (free < 0) return -1;
    this.change(id, (t) => {
      const players = seats.slice();
      players[free] = this.me;
      // Board games start right away; others start when someone presses Start.
      const kind = t.kind;
      const board = kind === 'chess' || kind === 'checkers';
      const game = board && (!t.game || t.players[free] === HOUSE || seats.every((p) => p === '')) ? newGameFor(kind, 2) : t.game;
      return { ...t, players, game };
    });
    return free;
  }

  leave(id: string) {
    this.change(id, (t) => {
      if (!t.players.includes(this.me)) return null;
      const players = t.players.map((p) => (p === this.me || p === HOUSE ? '' : p));
      const anyone = players.some((p) => p && this.isHere(p, t));
      return { ...t, players, game: anyone ? t.game : null };
    });
  }

  /** Puts the practice opponent in the empty seat of a board game. */
  addHouse(id: string) {
    this.change(id, (t) => {
      const seats = this.seatsOf(t);
      const free = seats.indexOf('');
      if (free < 0 || !(t.kind === 'chess' || t.kind === 'checkers')) return null;
      const players = seats.slice();
      players[free] = HOUSE;
      return { ...t, players, game: newGameFor(t.kind, 2) };
    });
  }

  /** Starts a new game for whoever is seated. */
  restart(id: string) {
    this.change(id, (t) => {
      const seats = this.seatsOf(t);
      const seated = seats.filter(Boolean);
      if (!seated.includes(this.me)) return null;
      // Pool, darts and bowling: seated players move to the front, in order.
      const board = t.kind === 'chess' || t.kind === 'checkers';
      const players = board ? seats : [...seated, ...new Array(seats.length - seated.length).fill('')];
      return { ...t, players, game: newGameFor(t.kind, board ? 2 : seated.length) };
    });
  }
}

/** Index of the player whose turn it is, for any game. */
export function turnSeat(t: TableState): number {
  const g = t.game;
  if (!g) return -1;
  switch (g.kind) {
    case 'chess': return g.s.turn === 'w' ? 0 : 1;
    case 'checkers': return g.s.turn === 'r' ? 0 : 1;
    case 'pool': return g.s.turn;
    case 'darts': return g.s.turn;
    case 'bowling': return g.s.turn;
    case 'pong': case 'cornhole': case 'horseshoes': return g.s.turn;
  }
}

/** True when the game has ended. */
export function gameOver(t: TableState): boolean {
  const g = t.game;
  if (!g) return false;
  switch (g.kind) {
    case 'chess': return ['checkmate', 'stalemate', 'draw'].includes(g.s.status);
    case 'checkers': return g.s.winner !== null || g.s.quiet >= 80;
    case 'pool': return g.s.winner !== null || g.s.over;
    case 'darts': return g.s.winner !== null;
    case 'bowling': return g.s.finished;
    case 'pong': case 'cornhole': case 'horseshoes': return g.s.winner !== null;
  }
}

/**
 * Passes the turn on from a player who has left the room, so the game does
 * not stall. Darts and pool move to the next player; in bowling the missing
 * player's frame is finished with gutter balls. Board games wait for a new
 * player instead (anyone can take the empty seat), so they return null.
 */
export function skipTurn(g: GameData): GameData | null {
  switch (g.kind) {
    case 'darts': {
      const n = g.s.scores.length;
      if (n < 2) return null;
      const turn = (g.s.turn + 1) % n;
      // A skipped turn keeps the score from the start of that turn.
      const scores = g.s.scores.slice();
      scores[g.s.turn] = g.s.dart === 0 ? scores[g.s.turn] : g.s.turnStart;
      return { ...g, s: { ...g.s, scores, turn, dart: 0, turnStart: scores[turn], hits: [], message: 'Turn skipped' } };
    }
    case 'pool':
      if (g.s.players < 2) return null;
      return { ...g, s: { ...g.s, turn: (g.s.turn + 1) % g.s.players, message: 'Turn skipped' } };
    case 'bowling': {
      let s = g.s;
      const who = s.turn;
      for (let i = 0; i < 3 && s.turn === who && !s.finished; i++) s = rollBall(s, new Array(10).fill(false));
      return { ...g, s: { ...s, message: 'Turn skipped' } };
    }
    case 'pong': { const s = skipPong(g.s); return s && { ...g, s }; }
    case 'cornhole': { const s = skipRounds(g.s); return s && { ...g, s }; }
    case 'horseshoes': { const s = skipRounds(g.s); return s && { ...g, s }; }
    default:
      return null;
  }
}

