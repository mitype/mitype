// How a finished game went for one player: for Seven Oaks perks (games
// played, wins) and the weekly bowling leaderboard. Pure, so the tests can
// check it.

import { HOUSE, gameOver, type TableState } from './gameStore';
import { totalScore } from './bowlingRules';

export interface GameResult {
  /** Did this player win? Only counts against another member (not the practice partner). */
  won: boolean;
  /** Their bowling score, for a finished bowling game. */
  bowling: number | null;
  /** True when at least one other member played. */
  versus: boolean;
}

/** The winning seat, or null for a draw or no winner yet. */
export function winningSeat(t: TableState): number | null {
  const g = t.game;
  if (!g || !gameOver(t)) return null;
  switch (g.kind) {
    // checkmate: the side to move has lost; white sits in seat 0
    case 'chess': return g.s.status === 'checkmate' ? (g.s.turn === 'w' ? 1 : 0) : null;
    case 'checkers': return g.s.winner === null ? null : g.s.winner === 'r' ? 0 : 1;
    case 'pool': return g.s.winner;
    case 'darts': return g.s.winner;
    case 'pong': case 'cornhole': case 'horseshoes': return g.s.winner;
    case 'bowling': {
      const totals = g.s.rolls.map((r) => totalScore(r));
      const best = Math.max(...totals);
      const at = totals.filter((v) => v === best);
      return at.length === 1 ? totals.indexOf(best) : null;
    }
  }
}

/** The result for `me`, or null when the game is not over or they did not play in it. */
export function resultFor(t: TableState, me: string): GameResult | null {
  const g = t.game;
  if (!g || !gameOver(t)) return null;
  const seat = t.players.indexOf(me);
  if (seat < 0) return null;
  const versus = t.players.some((p, i) => i !== seat && p && p !== HOUSE);
  const bowling = g.kind === 'bowling' && g.s.rolls[seat] ? totalScore(g.s.rolls[seat]) : null;
  return { won: versus && winningSeat(t) === seat, bowling, versus };
}
