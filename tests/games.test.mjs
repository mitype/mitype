// Tests for the lobby games (rules and physics). Run with: npm test
import { test } from 'node:test';
import { register } from 'node:module';

// Resolve extensionless app imports for the dynamic imports below.
register('./ts-resolve.mjs', import.meta.url);
import assert from 'node:assert/strict';

import {
  newChessGame, legalMoves, playChess, chessFromRows, squareFrom, practiceChessMove,
} from '../app/lobby/games/chessRules.ts';
import { newCheckersGame, checkersMoves, playCheckers } from '../app/lobby/games/checkersRules.ts';
import { scoreDart, newDartsGame, throwDart, DART_RINGS } from '../app/lobby/games/dartsRules.ts';
import { frameTotals, totalScore, newBowlingGame, rollBall, playerDone } from '../app/lobby/games/bowlingRules.ts';
import { newPoolGame, simulateShot, afterShot, BALL_R } from '../app/lobby/games/poolGame.ts';
import { simulateBowl } from '../app/lobby/games/bowlingPhysics.ts';

// Counting every legal sequence of moves to a fixed depth ("perft") is the
// standard way to prove a chess move generator right.
function perft(s, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(s)) n += perft(playChess(s, m.from, m.to), depth - 1);
  return n;
}

test('chess: move counts from the start match the reference numbers', () => {
  const s = newChessGame();
  assert.equal(perft(s, 1), 20);
  assert.equal(perft(s, 2), 400);
  assert.equal(perft(s, 3), 8902);
});

test('chess: a tricky middle game position (castling, en passant, pins) matches too', () => {
  // "Kiwipete", a well known test position.
  const s = chessFromRows('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R', 'w', 'KQkq');
  assert.equal(perft(s, 1), 48);
  assert.equal(perft(s, 2), 2039);
});

test('chess: fool\'s mate is checkmate, and illegal moves are refused', () => {
  let s = newChessGame();
  assert.equal(playChess(s, squareFrom('e2'), squareFrom('e5')), null);
  for (const [a, b] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) {
    s = playChess(s, squareFrom(a), squareFrom(b));
    assert.ok(s);
  }
  assert.equal(s.status, 'checkmate');
  assert.equal(legalMoves(s).length, 0);
});

test('chess: castling, en passant and promotion work', () => {
  let s = chessFromRows('r3k2r/8/8/8/8/8/8/R3K2R', 'w', 'KQkq');
  const castled = playChess(s, squareFrom('e1'), squareFrom('g1'));
  assert.equal(castled.board[squareFrom('f1')], 'R');
  assert.equal(castled.board[squareFrom('g1')], 'K');
  assert.ok(!castled.castling.includes('K') && !castled.castling.includes('Q'));

  s = chessFromRows('4k3/8/8/3pP3/8/8/8/4K3', 'w', '', squareFrom('d6'));
  const ep = playChess(s, squareFrom('e5'), squareFrom('d6'));
  assert.equal(ep.board[squareFrom('d5')], '');
  assert.equal(ep.board[squareFrom('d6')], 'P');

  s = chessFromRows('4k3/P7/8/8/8/8/8/4K3', 'w');
  const promoted = playChess(s, squareFrom('a7'), squareFrom('a8'));
  assert.equal(promoted.board[squareFrom('a8')], 'Q');
});

test('chess: stalemate and bare kings are draws', () => {
  assert.equal(chessFromRows('7k/5Q2/6K1/8/8/8/8/8', 'b').status, 'stalemate');
  assert.equal(chessFromRows('7k/8/6K1/8/8/8/8/8', 'b').status, 'draw');
});

test('chess: the practice opponent always plays a legal move and takes a free queen', () => {
  let s = newChessGame();
  for (let i = 0; i < 40 && legalMoves(s).length; i++) {
    const m = practiceChessMove(s);
    s = playChess(s, m.from, m.to);
    assert.ok(s);
  }
  const free = chessFromRows('4k3/8/8/3q4/8/8/8/3RK3', 'w');
  const m = practiceChessMove(free, () => 0.5);
  assert.equal(m.to, squareFrom('d5'));
});

test('checkers: opening moves, compulsory captures and crowning', () => {
  const s = newCheckersGame();
  assert.equal(checkersMoves(s).length, 7);
  // Red at c3 (row 2, col 2) and black at d4 (row 3, col 3): red must jump.
  const board = new Array(64).fill('');
  board[2 * 8 + 1] = 'r';
  board[3 * 8 + 2] = 'b';
  board[7 * 8 + 6] = 'b';
  const pos = { board, turn: 'r', chain: -1, last: null, winner: null, quiet: 0 };
  const moves = checkersMoves(pos);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].jumped, 3 * 8 + 2);
  const after = playCheckers(pos, moves[0].from, moves[0].to);
  assert.equal(after.board[3 * 8 + 2], '');

  const crown = new Array(64).fill('');
  crown[6 * 8 + 1] = 'r';
  crown[0 * 8 + 7] = 'b';
  const c = playCheckers({ board: crown, turn: 'r', chain: -1, last: null, winner: null, quiet: 0 }, 6 * 8 + 1, 7 * 8 + 0);
  assert.equal(c.board[7 * 8 + 0], 'R');
});

test('checkers: a double jump keeps the same piece jumping, and taking the last piece wins', () => {
  const board = new Array(64).fill('');
  board[0 * 8 + 1] = 'r';
  board[1 * 8 + 2] = 'b';
  board[3 * 8 + 4] = 'b';
  let s = { board, turn: 'r', chain: -1, last: null, winner: null, quiet: 0 };
  s = playCheckers(s, 1, 2 * 8 + 3);
  assert.equal(s.chain, 2 * 8 + 3);
  assert.equal(s.turn, 'r');
  s = playCheckers(s, 2 * 8 + 3, 4 * 8 + 5);
  assert.equal(s.winner, 'r');
});

test('darts: the board scores like a real one', () => {
  assert.deepEqual(scoreDart(0, 0), { score: 50, label: 'Bull' });
  assert.equal(scoreDart(0, 0.012).score, 25);
  assert.deepEqual(scoreDart(0, 0.103), { score: 60, label: 'T20' });
  assert.deepEqual(scoreDart(0, 0.166), { score: 40, label: 'D20' });
  assert.equal(scoreDart(0.05, 0).label, '6');
  assert.equal(scoreDart(0, -0.05).label, '3');
  assert.equal(scoreDart(-0.05, 0).label, '11');
  assert.equal(scoreDart(0, DART_RINGS.doubleOut + 0.01).score, 0);
});

test('darts: 301 counts down, busts go back, and exactly zero wins', () => {
  let s = newDartsGame(2);
  s = throwDart(s, 0, 0.103);  // T20
  s = throwDart(s, 0, 0.103);
  s = throwDart(s, 0, 0.103);
  assert.equal(s.scores[0], 121);
  assert.equal(s.turn, 1);
  s = { ...s, scores: [40, 30], turn: 1, dart: 0, turnStart: 30 };
  s = throwDart(s, 0, 0.103); // 60 > 30: bust
  assert.equal(s.message, 'Bust');
  assert.equal(s.scores[1], 30);
  assert.equal(s.turn, 0);
  s = throwDart(s, 0, 0.166); // D20 = 40
  assert.equal(s.winner, 0);
});

test('bowling: scoring for strikes, spares and a perfect game', () => {
  assert.equal(totalScore(new Array(12).fill(10)), 300);
  assert.equal(totalScore(new Array(21).fill(5)), 150);
  assert.equal(totalScore(new Array(20).fill(0)), 0);
  assert.deepEqual(frameTotals([10, 3, 4]), [17, 24]);
  assert.deepEqual(frameTotals([10, 3]), [null, null]);
  assert.deepEqual(frameTotals([7, 3, 4]), [14, null]);
  assert.equal(playerDone(new Array(20).fill(1)), true);
  assert.equal(playerDone(new Array(19).fill(1)), false);
});

test('bowling: turns pass after each frame and the tenth frame gives bonus balls', () => {
  let s = newBowlingGame(2);
  const all = new Array(10).fill(true);
  s = rollBall(s, all);
  assert.equal(s.message, 'Strike');
  assert.equal(s.turn, 1);
  const three = all.map((_, i) => i < 3);
  s = rollBall(s, three);
  assert.equal(s.turn, 1);
  assert.equal(s.standing.filter(Boolean).length, 7);
  s = rollBall(s, all);
  assert.equal(s.message, 'Spare');
  assert.equal(s.turn, 0);
  // A solo game of strikes is twelve balls.
  let solo = newBowlingGame(1);
  for (let i = 0; i < 12; i++) solo = rollBall(solo, all);
  assert.equal(solo.finished, true);
  assert.equal(totalScore(solo.rolls[0]), 300);
});

test('pool: the rack is tight and legal, and shots repeat exactly', () => {
  const g = newPoolGame(2);
  for (let i = 1; i < 16; i++) for (let j = i + 1; j < 16; j++) {
    const d = Math.hypot(g.balls[i * 3] - g.balls[j * 3], g.balls[i * 3 + 1] - g.balls[j * 3 + 1]);
    assert.ok(d >= BALL_R * 2 - 1e-9, `balls ${i} and ${j} overlap`);
  }
  const shot = { dx: 0.01, dz: -1, speed: 6 };
  const a = simulateShot(g.balls, shot);
  const b = simulateShot(g.balls, shot);
  assert.deepEqual(a.end, b.end);
  assert.equal(a.firstHit > 0, true);
  // The break spreads the balls.
  const moved = [...Array(15)].filter((_, k) => {
    const i = k + 1;
    return Math.hypot(a.end[i * 3] - g.balls[i * 3], a.end[i * 3 + 1] - g.balls[i * 3 + 1]) > 0.05;
  }).length;
  assert.ok(moved >= 8, `only ${moved} balls moved`);
  const next = afterShot(g, a);
  assert.equal(next.shots, 1);
});

test('pool: missing every ball is a foul that passes the turn', () => {
  const g = newPoolGame(2);
  const r = simulateShot(g.balls, { dx: 1, dz: 0, speed: 1 });
  assert.equal(r.firstHit, -1);
  const next = afterShot(g, r);
  assert.equal(next.turn, 1);
  assert.equal(next.message, 'No ball hit');
});

test('bowling: a straight fast ball knocks pins over, a wide one finds the gutter, both repeat exactly', () => {
  const up = new Array(10).fill(true);
  const straight = { x: 0.02, dx: 0, dz: -1, speed: 8, hook: 0 };
  const a = simulateBowl(up, straight);
  const b = simulateBowl(up, straight);
  assert.deepEqual(a.knocked, b.knocked);
  assert.ok(a.knocked.filter(Boolean).length >= 5, `only ${a.knocked.filter(Boolean).length} pins`);
  const wide = simulateBowl(up, { x: 0.4, dx: 0.2, dz: -1, speed: 7, hook: 0 });
  assert.equal(wide.gutter, true);
  assert.equal(wide.knocked.filter(Boolean).length, 0);
});

test('games: a player who left is skipped, so pool, darts and bowling never stall', async () => {
  const { skipTurn, newGameFor } = await import('../app/lobby/games/gameStore.ts');
  const darts = newGameFor('darts', 2);
  const d2 = skipTurn(darts);
  assert.equal(d2.s.turn, 1);
  assert.equal(d2.s.scores[0], 301);
  const pool = newGameFor('pool', 2);
  assert.equal(skipTurn(pool).s.turn, 1);
  assert.equal(skipTurn(newGameFor('pool', 1)), null);
  const bowl = newGameFor('bowling', 2);
  const b2 = skipTurn(bowl);
  assert.equal(b2.s.turn, 1);
  assert.deepEqual(b2.s.rolls[0], [0, 0]);
  assert.equal(skipTurn(newGameFor('chess', 2)), null);
});
