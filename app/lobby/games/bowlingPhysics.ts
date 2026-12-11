// Bowling ball and pin physics for the lobby lane. Pure code, and the same
// on every screen for the same throw (only + - * / and Math.sqrt, fixed steps).
//
// Lane coordinates in metres: x across the lane (0 in the middle), z along it,
// with the foul line at z = 0 and the pins further down at negative z. The
// lobby lane is shorter than a real one (to fit the room) but the pins, ball
// and lane width are real size.

export const LANE = { width: 1.05, length: 9.5, gutter: 0.24 } as const;
export const BALL = { r: 0.108, mass: 6.5 } as const;
export const PIN = { r: 0.06, mass: 1.5, height: 0.38 } as const;
/** Head pin position. Pins are 12 inches (0.3048 m) apart. */
export const HEAD_PIN_Z = -LANE.length + 0.9;
const SPACING = 0.3048;

/** Standing positions of the ten pins (head pin first, back row last). */
export const PIN_SPOTS: Array<{ x: number; z: number }> = (() => {
  const out: Array<{ x: number; z: number }> = [];
  const rowStep = SPACING * 0.8660254037844386;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      out.push({ x: (i - row / 2) * SPACING, z: HEAD_PIN_Z - row * rowStep });
    }
  }
  return out;
})();

export interface Throw {
  /** Where the ball is let go, across the lane (-0.4 to 0.4). */
  x: number;
  /** Direction, as a unit vector (mostly toward negative z). */
  dx: number;
  dz: number;
  /** Speed in m/s (about 5 to 9). */
  speed: number;
  /** Hook: sideways pull, -1 (left) to 1 (right). */
  hook: number;
}

export interface BowlResult {
  /** Every 1/60 s: ball x, z, then each pin's x, z and tilt (0 standing, 1 down). */
  frames: Float64Array[];
  knocked: boolean[];
  gutter: boolean;
}

const DT = 1 / 240;
const FRAME_STEPS = 4;
const MAX_STEPS = 240 * 7;

export function simulateBowl(standing: boolean[], t: Throw): BowlResult {
  const halfLane = LANE.width / 2;
  const n = 10;
  const px = new Float64Array(n);
  const pz = new Float64Array(n);
  const pvx = new Float64Array(n);
  const pvz = new Float64Array(n);
  const tilt = new Float64Array(n);
  const active = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = PIN_SPOTS[i].x;
    pz[i] = PIN_SPOTS[i].z;
    active[i] = standing[i] ? 1 : 0;
    tilt[i] = standing[i] ? 0 : 1;
  }
  const len = Math.sqrt(t.dx * t.dx + t.dz * t.dz) || 1;
  const speed = Math.max(2, Math.min(10, t.speed));
  let bx = Math.max(-halfLane + BALL.r, Math.min(halfLane - BALL.r, t.x));
  let bz = -0.2;
  let bvx = (t.dx / len) * speed;
  let bvz = (t.dz / len) * speed;
  const hook = Math.max(-1, Math.min(1, t.hook)) * 0.9; // m/s² sideways, once the ball grips
  let gutter = false;

  const frames: Float64Array[] = [];
  const snapshot = () => {
    const f = new Float64Array(2 + n * 3);
    f[0] = bx; f[1] = bz;
    for (let i = 0; i < n; i++) { f[2 + i * 3] = px[i]; f[3 + i * 3] = pz[i]; f[4 + i * 3] = tilt[i]; }
    frames.push(f);
  };
  snapshot();

  const ballPinD = BALL.r + PIN.r;
  const pinPinD = PIN.r * 2;
  let ballGone = false;

  for (let step = 1; step <= MAX_STEPS; step++) {
    // Ball: hooks in the back half of the lane, slows a little, drops into a gutter.
    if (!ballGone) {
      const back = bz < -LANE.length * 0.45;
      if (!gutter && back) bvx += hook * DT;
      bvx *= 1 - 0.02 * DT;
      bvz *= 1 - 0.02 * DT;
      bx += bvx * DT;
      bz += bvz * DT;
      if (!gutter && (bx > halfLane || bx < -halfLane)) {
        gutter = true;
        bx = bx > 0 ? halfLane + LANE.gutter / 2 : -halfLane - LANE.gutter / 2;
        bvx = 0;
      }
      if (bz < -LANE.length - 0.6) ballGone = true;
    }

    // Ball into pins (not from the gutter).
    if (!gutter && !ballGone) {
      for (let i = 0; i < n; i++) {
        if (!active[i]) continue;
        const dx = px[i] - bx;
        const dz = pz[i] - bz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= ballPinD * ballPinD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        px[i] += nx * (ballPinD - d);
        pz[i] += nz * (ballPinD - d);
        const rel = (bvx - pvx[i]) * nx + (bvz - pvz[i]) * nz;
        if (rel <= 0) continue;
        const impulse = (2 * rel) / (1 / BALL.mass + 1 / PIN.mass) * 0.85;
        bvx -= (impulse / BALL.mass) * nx;
        bvz -= (impulse / BALL.mass) * nz;
        pvx[i] += (impulse / PIN.mass) * nx;
        pvz[i] += (impulse / PIN.mass) * nz;
      }
    }

    // Pins: slide, knock each other, fall over once moving.
    for (let i = 0; i < n; i++) {
      if (!active[i]) continue;
      const sp = Math.sqrt(pvx[i] * pvx[i] + pvz[i] * pvz[i]);
      if (sp > 0.25 && tilt[i] < 1) tilt[i] = Math.min(1, tilt[i] + sp * DT * 3);
      const slow = Math.max(0, sp - 2.2 * DT) / (sp || 1);
      pvx[i] *= slow;
      pvz[i] *= slow;
      px[i] += pvx[i] * DT;
      pz[i] += pvz[i] * DT;
      // Off the deck: into the pit or the side gutters.
      if (pz[i] < -LANE.length - 0.3 || px[i] > halfLane + 0.1 || px[i] < -halfLane - 0.1) tilt[i] = 1;
    }
    for (let i = 0; i < n; i++) {
      if (!active[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!active[j]) continue;
        const dx = px[j] - px[i];
        const dz = pz[j] - pz[i];
        const d2 = dx * dx + dz * dz;
        if (d2 >= pinPinD * pinPinD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        const push = (pinPinD - d) / 2;
        px[i] -= nx * push; pz[i] -= nz * push;
        px[j] += nx * push; pz[j] += nz * push;
        const rel = (pvx[i] - pvx[j]) * nx + (pvz[i] - pvz[j]) * nz;
        if (rel <= 0) continue;
        const impulse = rel * 0.9;
        pvx[i] -= impulse * nx; pvz[i] -= impulse * nz;
        pvx[j] += impulse * nx; pvz[j] += impulse * nz;
        // A falling pin takes its neighbour down with it.
        if (tilt[i] > 0.3 && tilt[j] < 1) tilt[j] = Math.min(1, tilt[j] + 0.35);
        if (tilt[j] > 0.3 && tilt[i] < 1) tilt[i] = Math.min(1, tilt[i] + 0.35);
      }
    }
    // A pin that started to tip goes all the way down.
    for (let i = 0; i < n; i++) {
      if (active[i] && tilt[i] > 0.2 && tilt[i] < 1) tilt[i] = Math.min(1, tilt[i] + DT * 2.5);
    }

    if (step % FRAME_STEPS === 0) snapshot();
    let settled = ballGone;
    for (let i = 0; i < n && settled; i++) {
      if (active[i] && ((pvx[i] * pvx[i] + pvz[i] * pvz[i]) > 0.0004 || (tilt[i] > 0 && tilt[i] < 1))) settled = false;
    }
    if (settled) break;
  }
  snapshot();

  const knocked = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (!active[i]) continue;
    const moved = (px[i] - PIN_SPOTS[i].x) * (px[i] - PIN_SPOTS[i].x) + (pz[i] - PIN_SPOTS[i].z) * (pz[i] - PIN_SPOTS[i].z);
    knocked[i] = tilt[i] >= 0.5 || moved > 0.06 * 0.06;
  }
  return { frames, knocked, gutter };
}
