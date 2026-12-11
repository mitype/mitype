// Chess rules, written for the lobby (no outside library). Pure functions on
// plain data, so the same code runs for both players and the tests.
//
// Board: 64 squares, index = rank * 8 + file, a1 = 0, h1 = 7, a8 = 56.
// Pieces: 'P N B R Q K' for white, 'p n b r q k' for black, '' for empty.
// Covers every rule a casual game needs: check, checkmate, stalemate,
// castling, en passant, promotion (to a queen), the fifty move rule and
// draws by bare kings.

export type Colour = 'w' | 'b';

export interface ChessState {
  board: string[];
  turn: Colour;
  /** Castling still allowed: K Q (white king and queen side), k q (black). */
  castling: string;
  /** Square a pawn can capture into by en passant, or -1. */
  ep: number;
  /** Moves since the last capture or pawn move (for the fifty move rule). */
  halfmoves: number;
  /** Full move number, starting at 1. */
  moveNumber: number;
  /** The last move, for highlighting. */
  last: { from: number; to: number } | null;
  status: ChessStatus;
}

export type ChessStatus = 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw';

export interface ChessMove {
  from: number;
  to: number;
  promotion?: string;
  castle?: 'k' | 'q';
  enPassant?: boolean;
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

export function colourOf(piece: string): Colour | null {
  if (!piece) return null;
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

function boardFromRows(rows: string): string[] {
  const board: string[] = new Array(64).fill('');
  const ranks = rows.split('/');
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of ranks[r]) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        board[(7 - r) * 8 + file] = ch;
        file++;
      }
    }
  }
  return board;
}

export function newChessGame(): ChessState {
  return { board: boardFromRows(START), turn: 'w', castling: 'KQkq', ep: -1, halfmoves: 0, moveNumber: 1, last: null, status: 'playing' };
}

/** Builds a position from the board part of a FEN string (for tests and puzzles). */
export function chessFromRows(rows: string, turn: Colour = 'w', castling = '', ep = -1): ChessState {
  const s: ChessState = { board: boardFromRows(rows), turn, castling, ep, halfmoves: 0, moveNumber: 1, last: null, status: 'playing' };
  return { ...s, status: statusOf(s) };
}

export const fileOf = (sq: number) => sq & 7;
export const rankOf = (sq: number) => sq >> 3;
export function squareName(sq: number): string {
  return 'abcdefgh'[fileOf(sq)] + String(rankOf(sq) + 1);
}
export function squareFrom(name: string): number {
  return (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]);
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function at(f: number, r: number): number {
  return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f;
}

/** True when `sq` is attacked by any piece of colour `by`. */
export function attacked(board: string[], sq: number, by: Colour): boolean {
  const f = fileOf(sq);
  const r = rankOf(sq);
  const own = (p: string, type: string) => p !== '' && colourOf(p) === by && p.toLowerCase() === type;
  // Pawns attack diagonally forward.
  const dir = by === 'w' ? -1 : 1; // look back toward the attacker
  for (const df of [-1, 1]) {
    const s = at(f + df, r + dir);
    if (s >= 0 && own(board[s], 'p')) return true;
  }
  for (const [df, dr] of KNIGHT) {
    const s = at(f + df, r + dr);
    if (s >= 0 && own(board[s], 'n')) return true;
  }
  for (const [df, dr] of KING) {
    const s = at(f + df, r + dr);
    if (s >= 0 && own(board[s], 'k')) return true;
  }
  const slide = (dirs: number[][], types: string[]) => {
    for (const [df, dr] of dirs) {
      let ff = f + df;
      let rr = r + dr;
      for (;;) {
        const s = at(ff, rr);
        if (s < 0) break;
        const p = board[s];
        if (p) {
          if (colourOf(p) === by && types.includes(p.toLowerCase())) return true;
          break;
        }
        ff += df;
        rr += dr;
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, ['r', 'q']) || slide(BISHOP_DIRS, ['b', 'q']);
}

function kingSquare(board: string[], c: Colour): number {
  return board.indexOf(c === 'w' ? 'K' : 'k');
}

export function inCheck(board: string[], c: Colour): boolean {
  const k = kingSquare(board, c);
  return k >= 0 && attacked(board, k, c === 'w' ? 'b' : 'w');
}

/** Moves that follow how pieces move, before checking for leaving the king in check. */
function pseudoMoves(s: ChessState): ChessMove[] {
  const out: ChessMove[] = [];
  const { board, turn } = s;
  const enemy: Colour = turn === 'w' ? 'b' : 'w';
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || colourOf(p) !== turn) continue;
    const f = fileOf(sq);
    const r = rankOf(sq);
    const type = p.toLowerCase();
    if (type === 'p') {
      const dir = turn === 'w' ? 1 : -1;
      const startRank = turn === 'w' ? 1 : 6;
      const lastRank = turn === 'w' ? 7 : 0;
      const one = at(f, r + dir);
      if (one >= 0 && !board[one]) {
        out.push({ from: sq, to: one, promotion: rankOf(one) === lastRank ? (turn === 'w' ? 'Q' : 'q') : undefined });
        const two = at(f, r + dir * 2);
        if (r === startRank && two >= 0 && !board[two]) out.push({ from: sq, to: two });
      }
      for (const df of [-1, 1]) {
        const t = at(f + df, r + dir);
        if (t < 0) continue;
        if (board[t] && colourOf(board[t]) === enemy) {
          out.push({ from: sq, to: t, promotion: rankOf(t) === lastRank ? (turn === 'w' ? 'Q' : 'q') : undefined });
        } else if (t === s.ep) {
          out.push({ from: sq, to: t, enPassant: true });
        }
      }
    } else if (type === 'n' || type === 'k') {
      for (const [df, dr] of type === 'n' ? KNIGHT : KING) {
        const t = at(f + df, r + dr);
        if (t >= 0 && colourOf(board[t]) !== turn) out.push({ from: sq, to: t });
      }
      if (type === 'k') {
        // Castling: rights kept, squares between empty, king not in or through check.
        const home = turn === 'w' ? 4 : 60;
        if (sq === home && !attacked(board, sq, enemy)) {
          const k = turn === 'w' ? 'K' : 'k';
          const q = turn === 'w' ? 'Q' : 'q';
          const rook = turn === 'w' ? 'R' : 'r';
          if (s.castling.includes(k) && !board[home + 1] && !board[home + 2] && board[home + 3] === rook
            && !attacked(board, home + 1, enemy) && !attacked(board, home + 2, enemy)) {
            out.push({ from: sq, to: home + 2, castle: 'k' });
          }
          if (s.castling.includes(q) && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4] === rook
            && !attacked(board, home - 1, enemy) && !attacked(board, home - 2, enemy)) {
            out.push({ from: sq, to: home - 2, castle: 'q' });
          }
        }
      }
    } else {
      const dirs = type === 'r' ? ROOK_DIRS : type === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
      for (const [df, dr] of dirs) {
        let ff = f + df;
        let rr = r + dr;
        for (;;) {
          const t = at(ff, rr);
          if (t < 0) break;
          if (board[t]) {
            if (colourOf(board[t]) === enemy) out.push({ from: sq, to: t });
            break;
          }
          out.push({ from: sq, to: t });
          ff += df;
          rr += dr;
        }
      }
    }
  }
  return out;
}

function applyRaw(s: ChessState, m: ChessMove): ChessState {
  const board = s.board.slice();
  const piece = board[m.from];
  const captured = m.enPassant ? board[m.to + (s.turn === 'w' ? -8 : 8)] : board[m.to];
  board[m.to] = m.promotion ?? piece;
  board[m.from] = '';
  if (m.enPassant) board[m.to + (s.turn === 'w' ? -8 : 8)] = '';
  if (m.castle) {
    const home = s.turn === 'w' ? 4 : 60;
    if (m.castle === 'k') { board[home + 1] = board[home + 3]; board[home + 3] = ''; }
    else { board[home - 1] = board[home - 4]; board[home - 4] = ''; }
  }
  // Castling rights fall away when a king or rook moves, or a rook is taken.
  let castling = s.castling;
  const drop = (chars: string) => { for (const c of chars) castling = castling.replace(c, ''); };
  if (piece === 'K') drop('KQ');
  if (piece === 'k') drop('kq');
  for (const sq of [m.from, m.to]) {
    if (sq === 0) drop('Q');
    if (sq === 7) drop('K');
    if (sq === 56) drop('q');
    if (sq === 63) drop('k');
  }
  const pawn = piece.toLowerCase() === 'p';
  const ep = pawn && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1;
  return {
    board,
    turn: s.turn === 'w' ? 'b' : 'w',
    castling,
    ep,
    halfmoves: pawn || captured ? 0 : s.halfmoves + 1,
    moveNumber: s.turn === 'b' ? s.moveNumber + 1 : s.moveNumber,
    last: { from: m.from, to: m.to },
    status: 'playing',
  };
}

/** Every legal move for the side to move. */
export function legalMoves(s: ChessState): ChessMove[] {
  if (s.status === 'checkmate' || s.status === 'stalemate' || s.status === 'draw') return [];
  return pseudoMoves(s).filter((m) => !inCheck(applyRaw(s, m).board, s.turn));
}

function bareKings(board: string[]): boolean {
  const rest = board.filter((p) => p && p.toLowerCase() !== 'k');
  if (rest.length === 0) return true;
  // King and one bishop or knight against a bare king cannot mate.
  return rest.length === 1 && ['b', 'n'].includes(rest[0].toLowerCase());
}

function statusOf(s: ChessState): ChessStatus {
  const any = pseudoMoves(s).some((m) => !inCheck(applyRaw(s, m).board, s.turn));
  const check = inCheck(s.board, s.turn);
  if (!any) return check ? 'checkmate' : 'stalemate';
  if (s.halfmoves >= 100 || bareKings(s.board)) return 'draw';
  return check ? 'check' : 'playing';
}

/** Plays a move if it is legal; returns the new position, or null. */
export function playChess(s: ChessState, from: number, to: number): ChessState | null {
  const move = legalMoves(s).find((m) => m.from === from && m.to === to);
  if (!move) return null;
  const next = applyRaw(s, move);
  return { ...next, status: statusOf(next) };
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * A friendly practice opponent: takes the most valuable piece it safely can,
 * gives check when it can, and otherwise plays a sensible random move.
 */
export function practiceChessMove(s: ChessState, rand: () => number = Math.random): ChessMove | null {
  const moves = legalMoves(s);
  if (moves.length === 0) return null;
  let best: ChessMove[] = [];
  let bestScore = -Infinity;
  const enemy: Colour = s.turn === 'w' ? 'b' : 'w';
  for (const m of moves) {
    const next = applyRaw(s, m);
    const target = m.enPassant ? 'p' : s.board[m.to].toLowerCase();
    let score = target ? VALUE[target] * 10 : 0;
    if (m.promotion) score += 80;
    const moved = s.board[m.from].toLowerCase();
    // Do not leave the moved piece hanging.
    if (attacked(next.board, m.to, enemy)) score -= VALUE[moved] * 9;
    if (inCheck(next.board, enemy)) score += 4;
    const reply = { ...next, status: 'playing' as ChessStatus };
    if (statusOf(reply) === 'checkmate') score += 1000;
    score += rand() * 2;
    if (score > bestScore + 1e-9) { bestScore = score; best = [m]; }
    else if (Math.abs(score - bestScore) < 1e-9) best.push(m);
  }
  return best[0] ?? null;
}
