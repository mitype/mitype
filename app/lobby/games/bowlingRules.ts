// Ten pin bowling scoring and turns, for the lobby. Pure functions.
//
// Each player has ten frames. A strike (all ten with the first ball) scores
// 10 plus the next two balls; a spare (all ten with two balls) scores 10 plus
// the next ball. The tenth frame gives one or two bonus balls after a strike
// or spare.

export interface BowlingState {
  /** Balls rolled by each player, as pins knocked down, in order. */
  rolls: number[][];
  /** Whose turn it is. */
  turn: number;
  /** Which pins are still standing (10, front pin first). */
  standing: boolean[];
  /** Shown after a ball: "Strike", "Spare", a number, or "Gutter". */
  message: string;
  finished: boolean;
}

export function newBowlingGame(players: number): BowlingState {
  const n = Math.max(1, Math.min(4, players));
  return { rolls: Array.from({ length: n }, () => []), turn: 0, standing: new Array(10).fill(true), message: '', finished: false };
}

/** Splits a player's rolls into frames. */
export function framesOf(rolls: number[]): number[][] {
  const frames: number[][] = [];
  let i = 0;
  while (i < rolls.length && frames.length < 10) {
    if (frames.length === 9) {
      frames.push(rolls.slice(i, i + 3));
      break;
    }
    if (rolls[i] === 10) {
      frames.push([10]);
      i += 1;
    } else {
      frames.push(rolls.slice(i, i + 2));
      i += 2;
    }
  }
  return frames;
}

/** Running totals per frame (null where a frame cannot be scored yet). */
export function frameTotals(rolls: number[]): Array<number | null> {
  const out: Array<number | null> = [];
  let total = 0;
  let known = true;
  let i = 0;
  const frames = framesOf(rolls);
  for (let frame = 0; frame < frames.length; frame++) {
    let value: number | null;
    if (frame === 9) {
      const t = frames[9];
      const needed = t[0] === 10 || (t[0] ?? 0) + (t[1] ?? 0) === 10 ? 3 : 2;
      value = t.length >= needed ? t.slice(0, needed).reduce((a, b) => a + b, 0) : null;
    } else if (rolls[i] === 10) {
      value = i + 2 < rolls.length ? 10 + rolls[i + 1] + rolls[i + 2] : null;
      i += 1;
    } else if (i + 1 < rolls.length) {
      const two = rolls[i] + rolls[i + 1];
      value = two === 10 ? (i + 2 < rolls.length ? 10 + rolls[i + 2] : null) : two;
      i += 2;
    } else {
      value = null;
      i += 1;
    }
    if (value === null) known = false;
    if (known && value !== null) total += value;
    out.push(known ? total : null);
  }
  return out;
}

export function totalScore(rolls: number[]): number {
  const t = frameTotals(rolls).filter((v): v is number => v !== null);
  return t.length ? t[t.length - 1] : 0;
}

/** True when this player has bowled all ten frames. */
export function playerDone(rolls: number[]): boolean {
  const f = framesOf(rolls);
  if (f.length < 10) return false;
  const t = f[9];
  if (t.length === 3) return true;
  if (t.length === 2 && t[0] + t[1] < 10) return true;
  return false;
}

/** Where the current player is: frame (0 to 9) and ball within the frame. */
function position(rolls: number[]): { frame: number; ball: number; tenth: number[] } {
  const f = framesOf(rolls);
  if (f.length === 0) return { frame: 0, ball: 0, tenth: [] };
  const last = f[f.length - 1];
  const lastDone = f.length < 10 ? last[0] === 10 || last.length === 2 : false;
  if (f.length === 10) return { frame: 9, ball: last.length, tenth: last };
  return lastDone ? { frame: f.length, ball: 0, tenth: [] } : { frame: f.length - 1, ball: 1, tenth: [] };
}

/**
 * Records one ball. `knocked` lists which of the standing pins went down.
 * Resets the pins and passes the turn at the end of a frame.
 */
export function rollBall(s: BowlingState, knocked: boolean[]): BowlingState {
  if (s.finished) return s;
  const standing = s.standing.map((up, i) => up && !knocked[i]);
  const down = s.standing.filter((up, i) => up && knocked[i]).length;
  const rolls = s.rolls.map((r) => r.slice());
  const mine = rolls[s.turn];
  const before = position(mine);
  mine.push(down);

  const wasFull = s.standing.every(Boolean);
  let message: string;
  if (down === 10 && wasFull) message = 'Strike';
  else if (standing.every((u) => !u)) message = 'Spare';
  else if (down === 0) message = 'Gutter';
  else message = `${down} down`;

  // Does this player's frame continue, with the pins left standing?
  let frameOver: boolean;
  let resetPins = false;
  if (before.frame < 9) {
    frameOver = before.ball === 1 || down === 10;
  } else {
    const tenth = [...before.tenth, down];
    if (tenth.length === 1) { frameOver = false; resetPins = down === 10; }
    else if (tenth.length === 2) {
      const bonus = tenth[0] === 10 || tenth[0] + tenth[1] === 10;
      frameOver = !bonus;
      resetPins = bonus && (tenth[1] === 10 || tenth[0] + tenth[1] === 10);
    } else frameOver = true;
  }

  if (!frameOver) {
    return { rolls, turn: s.turn, standing: resetPins ? new Array(10).fill(true) : standing, message, finished: false };
  }
  const finished = rolls.every((r) => playerDone(r));
  return { rolls, turn: (s.turn + 1) % rolls.length, standing: new Array(10).fill(true), message, finished };
}
