// Pool for the lobby: ball physics and simplified 8 ball rules. Pure code.
//
// Every player's screen runs the same simulation from the same starting
// position and the same shot, and gets the same result. To make sure of that,
// the simulation only uses + - * / and Math.sqrt (which give identical
// results in every browser) and a fixed time step; the shot direction is sent
// as a ready made unit vector rather than an angle.
//
// Table coordinates are metres from the centre of the cloth: x across the
// table, z along it. Balls: 0 is the cue ball, 1 to 7 solids, 8 the eight
// ball, 9 to 15 stripes.

export const TABLE = { width: 1.12, length: 2.24 } as const;
export const BALL_R = 0.028575;
const HALF_W = TABLE.width / 2;
const HALF_L = TABLE.length / 2;

/** Pocket centres and capture radii. */
export const POCKETS: Array<{ x: number; z: number; r: number }> = [
  { x: -HALF_W, z: -HALF_L, r: 0.062 }, { x: HALF_W, z: -HALF_L, r: 0.062 },
  { x: -HALF_W - 0.01, z: 0, r: 0.056 }, { x: HALF_W + 0.01, z: 0, r: 0.056 },
  { x: -HALF_W, z: HALF_L, r: 0.062 }, { x: HALF_W, z: HALF_L, r: 0.062 },
];

export const HEAD_SPOT = { x: 0, z: HALF_L / 2 };
export const FOOT_SPOT = { x: 0, z: -HALF_L / 2 };
export const MAX_SPEED = 6.5;

const DT = 1 / 240;
const ROLL_DECEL = 0.24;     // m/s² of rolling resistance
const CUSHION = 0.78;        // bounce kept off a cushion
const BALL_BOUNCE = 0.95;    // bounce kept between balls
const STOP = 0.006;          // below this speed a ball is at rest
const FRAME_STEPS = 4;       // record a frame every 4 steps (60 a second)
const MAX_STEPS = 240 * 14;  // a shot never runs longer than 14 seconds

export type Group = 'solids' | 'stripes';

export interface PoolState {
  /** For each ball: x, z, and 1 if potted. 16 balls, 48 numbers. */
  balls: number[];
  turn: number;
  players: number;
  groups: Array<Group | null>;
  winner: number | null;
  /** Set when the game ends without a winner (solo game lost on the eight). */
  over: boolean;
  message: string;
  shots: number;
}

export interface Shot { dx: number; dz: number; speed: number }

export interface ShotResult {
  /** Ball positions every 1/60 s: 16 x (x, z, potted) per frame. */
  frames: Float64Array[];
  potted: number[];
  firstHit: number;
  end: number[];
}

function groupOf(ball: number): Group | 'eight' | 'cue' {
  if (ball === 0) return 'cue';
  if (ball === 8) return 'eight';
  return ball < 8 ? 'solids' : 'stripes';
}

/** The standard rack: eight ball in the middle, a solid and a stripe in the back corners. */
export function newPoolGame(players: number): PoolState {
  const balls: number[] = new Array(48).fill(0);
  balls[0] = HEAD_SPOT.x;
  balls[1] = HEAD_SPOT.z;
  // Order by rack position (row by row from the apex).
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
  const gap = BALL_R * 2 * 1.002;
  const rowStep = gap * 0.8660254037844386; // sqrt(3) / 2
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      const ball = order[k++];
      balls[ball * 3] = FOOT_SPOT.x + (i - row / 2) * gap;
      balls[ball * 3 + 1] = FOOT_SPOT.z - row * rowStep;
    }
  }
  const n = Math.max(1, Math.min(2, players));
  return { balls, turn: 0, players: n, groups: new Array(n).fill(null), winner: null, over: false, message: '', shots: 0 };
}

/** Runs a shot to the end. Identical input gives identical output everywhere. */
export function simulateShot(balls: number[], shot: Shot): ShotResult {
  const n = 16;
  const x = new Float64Array(n);
  const z = new Float64Array(n);
  const vx = new Float64Array(n);
  const vz = new Float64Array(n);
  const potted = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = balls[i * 3];
    z[i] = balls[i * 3 + 1];
    potted[i] = balls[i * 3 + 2] ? 1 : 0;
  }
  const len = Math.sqrt(shot.dx * shot.dx + shot.dz * shot.dz) || 1;
  const speed = Math.min(MAX_SPEED, Math.max(0, shot.speed));
  vx[0] = (shot.dx / len) * speed;
  vz[0] = (shot.dz / len) * speed;

  const frames: Float64Array[] = [];
  const pottedNow: number[] = [];
  let firstHit = -1;
  const snapshot = () => {
    const f = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { f[i * 3] = x[i]; f[i * 3 + 1] = z[i]; f[i * 3 + 2] = potted[i]; }
    frames.push(f);
  };
  snapshot();

  const limitX = HALF_W - BALL_R;
  const limitZ = HALF_L - BALL_R;
  const minD = BALL_R * 2;

  for (let step = 1; step <= MAX_STEPS; step++) {
    let moving = false;
    for (let i = 0; i < n; i++) {
      if (potted[i]) continue;
      const sp = Math.sqrt(vx[i] * vx[i] + vz[i] * vz[i]);
      if (sp < STOP) { vx[i] = 0; vz[i] = 0; continue; }
      moving = true;
      const slow = Math.max(0, sp - ROLL_DECEL * DT) / sp;
      vx[i] *= slow;
      vz[i] *= slow;
      x[i] += vx[i] * DT;
      z[i] += vz[i] * DT;

      // Into a pocket?
      for (let p = 0; p < POCKETS.length; p++) {
        const ddx = x[i] - POCKETS[p].x;
        const ddz = z[i] - POCKETS[p].z;
        if (ddx * ddx + ddz * ddz < POCKETS[p].r * POCKETS[p].r) {
          potted[i] = 1;
          vx[i] = 0;
          vz[i] = 0;
          pottedNow.push(i);
          break;
        }
      }
      if (potted[i]) continue;

      // Cushions (with gaps where the pockets are).
      const nearCornerZ = z[i] > limitZ - 0.05 || z[i] < -limitZ + 0.05;
      const nearSide = z[i] > -0.06 && z[i] < 0.06;
      const nearCornerX = x[i] > limitX - 0.05 || x[i] < -limitX + 0.05;
      if (!(nearCornerZ || nearSide)) {
        if (x[i] > limitX) { x[i] = limitX - (x[i] - limitX); vx[i] = -vx[i] * CUSHION; }
        else if (x[i] < -limitX) { x[i] = -limitX + (-limitX - x[i]); vx[i] = -vx[i] * CUSHION; }
      } else if (x[i] > limitX + 0.05 || x[i] < -limitX - 0.05) {
        // Rattled in the pocket mouth without dropping: knock it back.
        x[i] = x[i] > 0 ? limitX : -limitX;
        vx[i] = -vx[i] * CUSHION;
      }
      if (!nearCornerX) {
        if (z[i] > limitZ) { z[i] = limitZ - (z[i] - limitZ); vz[i] = -vz[i] * CUSHION; }
        else if (z[i] < -limitZ) { z[i] = -limitZ + (-limitZ - z[i]); vz[i] = -vz[i] * CUSHION; }
      } else if (z[i] > limitZ + 0.05 || z[i] < -limitZ - 0.05) {
        z[i] = z[i] > 0 ? limitZ : -limitZ;
        vz[i] = -vz[i] * CUSHION;
      }
    }

    // Ball to ball collisions (equal masses).
    for (let i = 0; i < n; i++) {
      if (potted[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (potted[j]) continue;
        const dx = x[j] - x[i];
        const dz = z[j] - z[i];
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        // Push apart so they just touch.
        const push = (minD - d) / 2;
        x[i] -= nx * push; z[i] -= nz * push;
        x[j] += nx * push; z[j] += nz * push;
        const rel = (vx[i] - vx[j]) * nx + (vz[i] - vz[j]) * nz;
        if (rel <= 0) continue;
        const impulse = rel * (1 + BALL_BOUNCE) / 2;
        vx[i] -= impulse * nx; vz[i] -= impulse * nz;
        vx[j] += impulse * nx; vz[j] += impulse * nz;
        if (firstHit < 0) {
          if (i === 0) firstHit = j;
          else if (j === 0) firstHit = i;
        }
        moving = true;
      }
    }

    if (step % FRAME_STEPS === 0) snapshot();
    if (!moving) break;
  }
  snapshot();

  const end: number[] = new Array(48);
  for (let i = 0; i < n; i++) { end[i * 3] = x[i]; end[i * 3 + 1] = z[i]; end[i * 3 + 2] = potted[i]; }
  return { frames, potted: pottedNow, firstHit, end };
}

function cleared(balls: number[], group: Group): boolean {
  for (let b = 1; b <= 15; b++) {
    if (b === 8) continue;
    if (groupOf(b) === group && !balls[b * 3 + 2]) return false;
  }
  return true;
}

/** A free spot for the cue ball: the head spot, or a little behind it. */
function respotCue(balls: number[]): number[] {
  const out = balls.slice();
  let zPos = HEAD_SPOT.z;
  for (let tries = 0; tries < 12; tries++) {
    let clear = true;
    for (let b = 1; b < 16; b++) {
      if (out[b * 3 + 2]) continue;
      const dx = out[b * 3] - HEAD_SPOT.x;
      const dz = out[b * 3 + 1] - zPos;
      if (dx * dx + dz * dz < (BALL_R * 2.2) * (BALL_R * 2.2)) { clear = false; break; }
    }
    if (clear) break;
    zPos += BALL_R * 2.5;
  }
  out[0] = HEAD_SPOT.x;
  out[1] = zPos;
  out[2] = 0;
  return out;
}

/** Applies the rules after a shot and moves the game on. */
export function afterShot(s: PoolState, result: ShotResult): PoolState {
  let balls = result.end.slice();
  const me = s.turn;
  const other = (me + 1) % s.players;
  const groups = s.groups.slice();
  const cuePotted = result.potted.includes(0);
  const eight = result.potted.includes(8);
  const objects = result.potted.filter((b) => b !== 0 && b !== 8);
  const mine = groups[me];
  const myClearBefore = mine ? cleared(s.balls, mine) : false;

  // Foul: cue ball potted, hit nothing, or hit the wrong group first.
  let foul = cuePotted || result.firstHit < 0;
  if (!foul && mine) {
    const first = groupOf(result.firstHit);
    foul = myClearBefore ? first !== 'eight' : first !== mine;
  }

  const base = { ...s, shots: s.shots + 1 };
  if (eight) {
    const won = !!mine && myClearBefore && !cuePotted;
    if (s.players === 1) {
      return { ...base, balls, groups, winner: won ? 0 : null, over: !won, message: won ? 'You cleared the table' : 'The eight went down early' };
    }
    return { ...base, balls, groups, winner: won ? me : other, message: won ? 'Eight ball sunk' : 'Eight ball sunk too early' };
  }

  // The first ball potted picks your group.
  let message = '';
  if (!mine && objects.length && !foul) {
    const g = groupOf(objects[0]) as Group;
    groups[me] = g;
    if (s.players === 2) groups[other] = g === 'solids' ? 'stripes' : 'solids';
    message = `You are ${g}`;
  }
  const own = groups[me];
  const pottedOwn = own ? objects.some((b) => groupOf(b) === own) : objects.length > 0;

  if (cuePotted) {
    balls = respotCue(balls);
    message = 'Scratch';
  } else if (foul) {
    message = result.firstHit < 0 ? 'No ball hit' : 'Wrong ball first';
  }
  const keepGoing = !foul && pottedOwn;
  return {
    ...base,
    balls,
    groups,
    turn: keepGoing || s.players === 1 ? me : other,
    message: message || (keepGoing ? 'Nice, go again' : ''),
  };
}

/** True when ball `i` is still on the table. */
export const onTable = (balls: number[], i: number) => !balls[i * 3 + 2];
