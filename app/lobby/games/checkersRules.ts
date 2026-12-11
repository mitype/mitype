// Checkers (American rules, 8 x 8), written for the lobby. Pure functions on
// plain data.
//
// Board: 64 squares, index = row * 8 + col, row 0 at red's side. Only the dark
// squares ((row + col) odd) are used. Pieces: 'r' red man, 'R' red king,
// 'b' black man, 'B' black king, '' empty. Red moves first, up the board.
// Rules: men move and capture diagonally forward, kings both ways; captures
// are compulsory; a capture must continue while the same piece can jump
// again; a man reaching the far row is crowned and its turn ends. You lose
// when you have no pieces or no legal move.

export type Side = 'r' | 'b';

export interface CheckersState {
  board: string[];
  turn: Side;
  /** While a multi jump is under way, the piece that must keep jumping. */
  chain: number;
  last: { from: number; to: number } | null;
  winner: Side | null;
  /** Moves without a capture or a man moving, for a draw after 80. */
  quiet: number;
}

export interface CheckersMove { from: number; to: number; jumped: number }

export const sideOf = (p: string): Side | null => (p ? (p.toLowerCase() as Side) : null);
const isKing = (p: string) => p === 'R' || p === 'B';

export function newCheckersGame(): CheckersState {
  const board: string[] = new Array(64).fill('');
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      if ((row + col) % 2 === 0) continue;
      if (row < 3) board[row * 8 + col] = 'r';
      else if (row > 4) board[row * 8 + col] = 'b';
    }
  }
  return { board, turn: 'r', chain: -1, last: null, winner: null, quiet: 0 };
}

function dirsFor(p: string): number[][] {
  if (isKing(p)) return [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  return sideOf(p) === 'r' ? [[1, 1], [1, -1]] : [[-1, 1], [-1, -1]];
}

function at(row: number, col: number): number {
  return row < 0 || row > 7 || col < 0 || col > 7 ? -1 : row * 8 + col;
}

function jumpsFrom(board: string[], sq: number): CheckersMove[] {
  const p = board[sq];
  if (!p) return [];
  const row = sq >> 3;
  const col = sq & 7;
  const out: CheckersMove[] = [];
  for (const [dr, dc] of dirsFor(p)) {
    const mid = at(row + dr, col + dc);
    const to = at(row + dr * 2, col + dc * 2);
    if (mid < 0 || to < 0) continue;
    if (board[mid] && sideOf(board[mid]) !== sideOf(p) && !board[to]) out.push({ from: sq, to, jumped: mid });
  }
  return out;
}

function stepsFrom(board: string[], sq: number): CheckersMove[] {
  const p = board[sq];
  const row = sq >> 3;
  const col = sq & 7;
  const out: CheckersMove[] = [];
  for (const [dr, dc] of dirsFor(p)) {
    const to = at(row + dr, col + dc);
    if (to >= 0 && !board[to]) out.push({ from: sq, to, jumped: -1 });
  }
  return out;
}

/** Every legal move for the side to move (captures only, if any capture exists). */
export function checkersMoves(s: CheckersState): CheckersMove[] {
  if (s.winner || s.quiet >= 80) return [];
  if (s.chain >= 0) return jumpsFrom(s.board, s.chain);
  const mine: number[] = [];
  for (let sq = 0; sq < 64; sq++) if (sideOf(s.board[sq]) === s.turn) mine.push(sq);
  const jumps = mine.flatMap((sq) => jumpsFrom(s.board, sq));
  if (jumps.length) return jumps;
  return mine.flatMap((sq) => stepsFrom(s.board, sq));
}

function finish(s: CheckersState): CheckersState {
  const theirs = s.board.some((p) => sideOf(p) === s.turn);
  if (!theirs || checkersMoves(s).length === 0) return { ...s, winner: s.turn === 'r' ? 'b' : 'r' };
  return s;
}

/** Plays a move if it is legal; returns the new position, or null. */
export function playCheckers(s: CheckersState, from: number, to: number): CheckersState | null {
  const move = checkersMoves(s).find((m) => m.from === from && m.to === to);
  if (!move) return null;
  const board = s.board.slice();
  let piece = board[from];
  board[from] = '';
  if (move.jumped >= 0) board[move.jumped] = '';
  const row = to >> 3;
  const crowned = !isKing(piece) && ((piece === 'r' && row === 7) || (piece === 'b' && row === 0));
  if (crowned) piece = piece.toUpperCase();
  board[to] = piece;
  const quiet = move.jumped >= 0 || !isKing(piece) || crowned ? 0 : s.quiet + 1;
  // Keep jumping with the same piece if it can (unless it was just crowned).
  if (move.jumped >= 0 && !crowned && jumpsFrom(board, to).length > 0) {
    return { board, turn: s.turn, chain: to, last: { from, to }, winner: null, quiet };
  }
  const next: CheckersState = { board, turn: s.turn === 'r' ? 'b' : 'r', chain: -1, last: { from, to }, winner: null, quiet };
  if (quiet >= 80) return next;
  return finish(next);
}

/** True when the game ended level (80 moves with only kings shuffling). */
export function checkersDrawn(s: CheckersState): boolean {
  return !s.winner && s.quiet >= 80;
}

/** A friendly practice opponent: prefers long captures and crowning, otherwise random. */
export function practiceCheckersMove(s: CheckersState, rand: () => number = Math.random): CheckersMove | null {
  const moves = checkersMoves(s);
  if (moves.length === 0) return null;
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    let score = rand();
    if (m.jumped >= 0) score += 10;
    const row = m.to >> 3;
    const p = s.board[m.from];
    if ((p === 'r' && row === 7) || (p === 'b' && row === 0)) score += 6;
    // Stay on the edges a little more, where pieces cannot be jumped.
    const col = m.to & 7;
    if (col === 0 || col === 7) score += 0.5;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}
