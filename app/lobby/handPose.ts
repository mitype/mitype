// Hands and arms placed on purpose: a peace sign, and an arm held out to a
// camera. The motion clips have neither, so the bones are turned directly,
// after the clip has moved them. Works for every character, because each one's
// own rest pose says which way its palms, fingers and thumbs point.

import * as THREE from 'three';
import type { Thrower } from './throwers';

type Side = 'Left' | 'Right';
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;

interface Joint { bone: THREE.Object3D; rest: THREE.Quaternion; /** Turning about this (in the joint's own space) closes the finger into the palm. */ curl: THREE.Vector3; /** And about this spreads the fingers apart. */ splay: THREE.Vector3 }
interface Arm {
  upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; a: number; b: number;
  /** Fingers and palm directions in the hand's own space. */
  tips: THREE.Vector3; palm: THREE.Vector3;
  fingers: Array<Joint[]>; thumb: Joint[];
}

/** A leg, with its foot as it stands in the rest pose. */
interface Leg { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; a: number; b: number; foot: THREE.Vector3; flat: THREE.Quaternion }
interface Limb { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; a: number; b: number }

const v = () => new THREE.Vector3();
const q = () => new THREE.Quaternion();
const T = { s: v(), e: v(), w: v(), d: v(), p: v(), x: v(), y: v(), z: v(), m: new THREE.Matrix4(), q1: q(), q2: q(), q3: q(), was: q() };

/** Turns a bone (given its wanted rotation in the world) as far as `k` says. */
function setWorld(bone: THREE.Object3D, want: THREE.Quaternion, k: number) {
  if (bone.parent) { bone.parent.getWorldQuaternion(T.q3).invert(); want.premultiply(T.q3); }
  bone.quaternion.slerp(want, k);
  bone.updateMatrixWorld(true);
}
/** Points a bone so that `child` lies along `dir` from it. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3, k: number) {
  bone.getWorldPosition(T.s); child.getWorldPosition(T.d).sub(T.s).normalize();
  T.q1.setFromUnitVectors(T.d, dir);
  bone.getWorldQuaternion(T.q2).premultiply(T.q1);
  setWorld(bone, T.q2, k);
}

/** What the arms and head should do, in world space. */
export interface Posture {
  /** This hand makes the sign. */
  peace: Side | null;
  /** Which one: a peace sign or a wave (a kiss goes with the peace sign). */
  sign?: 'peace' | 'wave' | 'kiss';
  /** Standing: the arm holding the camera reaches lower, out of the picture. */
  low?: boolean;
  /** Seconds, for a wave's small movement. */
  time?: number;
  /** This hand holds the camera here. */
  hold: Side | null;
  lens: THREE.Vector3 | null;
  /** Leaning in: forward, and to one side (radians). */
  lean: number; tilt: number;
}

export class Hands {
  private readonly arms: Partial<Record<Side, Arm>> = {};
  private readonly head: THREE.Object3D | null;
  private readonly neck: THREE.Object3D | null;
  private readonly spine: THREE.Object3D | null;
  private readonly face = v();
  private readonly legs: Partial<Record<Side, Leg>> = {};
  private readonly back: THREE.Object3D[] = [];

  /** `model` must still be in its rest pose. */
  constructor(model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const get = (n: string) => model.getObjectByName(n) ?? null;
    this.head = get('Head'); this.neck = get('Neck'); this.spine = get('Spine1') ?? get('Spine');
    if (this.head) this.face.set(0, 0, 1).applyQuaternion(this.head.getWorldQuaternion(q()).invert());
    this.back = ['Spine', 'Spine1', 'Spine2'].map(get).filter((o): o is THREE.Object3D => !!o);
    for (const side of ['Left', 'Right'] as const) {
      const [thigh, shin, foot] = [get(`${side}UpLeg`), get(`${side}Leg`), get(`${side}Foot`)];
      if (thigh && shin && foot) {
        const [H, K, A] = [thigh, shin, foot].map((o) => o.getWorldPosition(v()));
        this.legs[side] = { upper: thigh, fore: shin, hand: foot, a: K.distanceTo(H), b: A.distanceTo(K), foot: A, flat: foot.getWorldQuaternion(q()) };
      }
      const upper = get(`${side}Arm`); const fore = get(`${side}ForeArm`); const hand = get(`${side}Hand`);
      const mid = get(`${side}HandMiddle1`) ?? get(`${side}HandIndex1`);
      if (!upper || !fore || !hand || !mid) continue;
      const [S, E, W, M] = [upper, fore, hand, mid].map((o) => o.getWorldPosition(v()));
      const tips = M.clone().sub(W).normalize();
      const palm = new THREE.Vector3(0, -1, 0).addScaledVector(tips, tips.y).normalize();
      const inv = hand.getWorldQuaternion(q()).invert();
      const joint = (bone: THREE.Object3D, curl: THREE.Vector3, splay: THREE.Vector3): Joint => {
        const back = bone.getWorldQuaternion(q()).invert();
        return { bone, rest: bone.quaternion.clone(), curl: curl.clone().applyQuaternion(back).normalize(), splay: splay.clone().applyQuaternion(back).normalize() };
      };
      const across = v().crossVectors(tips, palm).normalize();
      const chain = (name: string, curl: THREE.Vector3) => [1, 2, 3].map((i) => get(`${side}Hand${name}${i}`)).filter((o): o is THREE.Object3D => !!o).map((o) => joint(o, curl, palm));
      const fingers = FINGERS.map((f) => chain(f, across));
      // the thumb folds over the palm, toward the ring finger
      const t1 = get(`${side}HandThumb1`); const t2 = get(`${side}HandThumb2`); const ring = get(`${side}HandRing1`) ?? mid;
      let thumb: Joint[] = [];
      if (t1 && t2) {
        const along = t2.getWorldPosition(v()).sub(t1.getWorldPosition(v())).normalize();
        const goal = ring.getWorldPosition(v()).addScaledVector(palm, 0.035).sub(t1.getWorldPosition(v())).normalize();
        thumb = chain('Thumb', v().crossVectors(along, goal).normalize());
      }
      this.arms[side] = { upper, fore, hand, a: E.distanceTo(S), b: W.distanceTo(E), tips: tips.clone().applyQuaternion(inv), palm: palm.applyQuaternion(inv), fingers, thumb };
    }
  }

  /** Reaches for `to` with the elbow toward `elbow`, `k` of the way. */
  private reach(arm: Limb, to: THREE.Vector3, elbow: THREE.Vector3, k: number, most = 0.985) {
    const s = arm.upper.getWorldPosition(v());
    const d = v().copy(to).sub(s); const far = arm.a + arm.b;
    const l = Math.min(d.length(), far * most); d.normalize();
    // the elbow, from the three sides of the triangle
    const along = (arm.a * arm.a - arm.b * arm.b + l * l) / (2 * l); const out = Math.sqrt(Math.max(0, arm.a * arm.a - along * along));
    const side = v().copy(elbow).addScaledVector(d, -elbow.dot(d)).normalize();
    const e = v().copy(s).addScaledVector(d, along).addScaledVector(side, out);
    aim(arm.upper, arm.fore, v().copy(e).sub(s).normalize(), k);
    const w = v().copy(s).addScaledVector(d, l);
    aim(arm.fore, arm.hand, w.sub(arm.fore.getWorldPosition(v())).normalize(), k);
  }
  /** Turns the hand so its fingers point along `tips` and its palm looks along `palm`. */
  private turn(arm: Arm, tips: THREE.Vector3, palm: THREE.Vector3, k: number) {
    const y = v().copy(tips).normalize(); const z = v().copy(palm).addScaledVector(y, -palm.dot(y)).normalize(); const x = v().crossVectors(y, z);
    const want = q().setFromRotationMatrix(T.m.makeBasis(x, y, z));
    const y0 = arm.tips; const z0 = v().copy(arm.palm).addScaledVector(y0, -arm.palm.dot(y0)).normalize(); const x0 = v().crossVectors(y0, z0);
    want.multiply(T.q1.setFromRotationMatrix(T.m.makeBasis(x0, y0, z0)).invert());
    setWorld(arm.hand, want, k);
  }
  private bend(j: Joint, curl: number, splay: number, k: number) {
    T.q1.setFromAxisAngle(j.curl, curl); T.q2.setFromAxisAngle(j.splay, splay);
    T.was.copy(j.rest).multiply(T.q2).multiply(T.q1);
    j.bone.quaternion.slerp(T.was, k);
  }

  /** How far the hips must rise for these legs to stand easily straight (the shared clips sit lower for long legs). */
  standing(ground: THREE.Object3D): number {
    const { Left: l, Right: r } = this.legs;
    if (!l || !r) return 0;
    const y = (l.upper.getWorldPosition(T.s).y + r.upper.getWorldPosition(T.d).y) / 2 - ground.getWorldPosition(T.w).y;
    const want = (l.foot.y + r.foot.y) / 2 + (l.a + l.b) * 0.996;
    return Math.min(0.2, Math.max(-0.1, want - y));
  }

  /**
   * A throw: back, legs, both arms and the eyes, from a ThrowPose. The hips have
   * already been moved (Character.tsx); the feet stay planted on the ground.
   */
  throwing(who: Thrower, model: THREE.Object3D) {
    const { pose: p, k } = who;
    const ground = model.parent;
    if (k < 0.002 || !ground) return;
    model.updateWorldMatrix(true, true);
    const root = ground.getWorldQuaternion(q());
    const fwd = v().set(0, 0, 1).applyQuaternion(root); const right = v().set(-1, 0, 0).applyQuaternion(root); const up = v().set(0, 1, 0);
    const way = (d: readonly number[]) => v().addScaledVector(right, d[0]).addScaledVector(up, d[1]).addScaledVector(fwd, d[2]);
    // back: bent and turned a little at every joint
    const n = this.back.length || 1;
    for (const b of this.back) {
      b.getWorldQuaternion(T.q2)
        .premultiply(q().setFromAxisAngle(right, -p.lean / n)).premultiply(q().setFromAxisAngle(up, p.twist / n)).premultiply(q().setFromAxisAngle(fwd, p.side / n));
      setWorld(b, T.q2, k);
    }
    // feet
    for (const side of ['Left', 'Right'] as const) {
      const leg = this.legs[side];
      if (!leg) continue;
      const mine = side === 'Left';
      const heel = mine ? p.heelL : p.heelR;
      const to = v().set(leg.foot.x, leg.foot.y + (mine ? p.lift : 0) + 0.13 * Math.sin(heel), leg.foot.z + (mine ? p.step : 0.03) + 0.13 * (1 - Math.cos(heel)));
      ground.localToWorld(to);
      this.reach(leg, to, v().copy(fwd).addScaledVector(right, mine ? -0.12 : 0.12), k, 0.999);
      T.q2.copy(root).multiply(leg.flat).premultiply(q().setFromAxisAngle(right, -heel));
      setWorld(leg.hand, T.q2, k);
    }
    // eyes on the target
    if (this.head) {
      const at = this.head.getWorldPosition(v());
      const want = v().set(who.eyes.x, who.eyes.y, who.eyes.z).sub(at).normalize();
      const now = v().copy(this.face).applyQuaternion(this.head.getWorldQuaternion(q()));
      const turn = q().setFromUnitVectors(now, want);
      if (this.neck) { this.neck.getWorldQuaternion(T.q2).premultiply(q().slerp(turn, 0.4)); setWorld(this.neck, T.q2, k); }
      now.copy(this.face).applyQuaternion(this.head.getWorldQuaternion(q()));
      this.head.getWorldQuaternion(T.q2).premultiply(turn.setFromUnitVectors(now, want));
      setWorld(this.head, T.q2, k * 0.85);
    }
    const [R, L] = [this.arms.Right, this.arms.Left];
    if (!R || !L) return;
    const to = R.upper.getWorldPosition(v()).add(way(p.hand).multiplyScalar(R.a + R.b));
    this.reach(R, to, way(p.elbow), k);
    this.turn(R, way(p.tips), way(p.palm), k);
    const close = (arm: Arm, g: number) => {
      arm.fingers.forEach((f, i) => f.forEach((j, m) => this.bend(j, [0.75, 1.15, 0.7][m] * g, m ? 0 : (i - 1.5) * 0.05 * (1 - g), k)));
      arm.thumb.forEach((j, m) => this.bend(j, [0.35, 0.3, 0.3][m] * g, 0, k));
    };
    close(R, p.grip);
    // what sits in a hand: its place, the way of the fingers, and out of the palm
    const grip = (arm: Arm, along: number, out: number, at: THREE.Vector3) => {
      arm.hand.getWorldQuaternion(T.q3);
      return arm.hand.getWorldPosition(at).addScaledVector(v().copy(arm.tips).applyQuaternion(T.q3), along).addScaledVector(v().copy(arm.palm).applyQuaternion(T.q3), out);
    };
    const facing = (arm: Arm, o: THREE.Quaternion) => {
      arm.hand.getWorldQuaternion(T.q3);
      const y = v().copy(arm.palm).applyQuaternion(T.q3).normalize(); const f = v().copy(arm.tips).applyQuaternion(T.q3); const z = f.addScaledVector(y, -f.dot(y)).normalize();
      return o.setFromRotationMatrix(T.m.makeBasis(v().crossVectors(y, z), y, z));
    };
    // the other arm: beside the ball, holding the rest at the waist, or loose and balancing
    const loose = Math.max(0, 1 - p.help - p.carry);
    const s = L.upper.getWorldPosition(v()); const far = L.a + L.b;
    const ball = grip(R, 0.085, 0.13, v());
    const free = v().copy(s).add(way([-0.20 - 0.12 * p.lean, -0.90 + 0.10 * Math.abs(p.twist), 0.10 - 0.8 * p.twist]).multiplyScalar(far));
    const waist = v().copy(s).add(way([0.10, -0.58, 0.46]).multiplyScalar(far));
    const beside = v().copy(ball).addScaledVector(right, -0.135).addScaledVector(up, -0.045).addScaledVector(fwd, -0.05);
    const at = v().addScaledVector(free, loose).addScaledVector(waist, p.carry).addScaledVector(beside, p.help).divideScalar(loose + p.carry + p.help);
    this.reach(L, at, way([-0.45, -0.6, -0.7]), k);
    const tips = v().addScaledVector(way([-0.1, -1, 0.2]), loose).addScaledVector(way([0.55, 0.05, 0.85]), p.carry).addScaledVector(way([0.1, 0.75, 0.65]), p.help);
    const palm = v().addScaledVector(way([1, 0, 0.05]), loose).addScaledVector(way([0, 1, 0]), p.carry).addScaledVector(way([1, 0.1, 0]), p.help);
    this.turn(L, tips, palm, k);
    close(L, 0.28 * loose + 0.42 * p.carry + 0.18 * p.help);
    if (who.held) who.held(grip(R, 0.085, 0, T.x), facing(R, T.q1), grip(L, 0.085, 0, T.y), facing(L, T.q2));
  }

  /** Call after the motion clip has moved the bones. `k`: 0 leaves them alone, 1 is fully in the pose. */
  apply(p: Posture, model: THREE.Object3D, k: number) {
    if (k < 0.002) return;
    model.updateWorldMatrix(true, true);
    const root = model.getWorldQuaternion(q());
    const fwd = v().set(0, 0, 1).applyQuaternion(root); const left = v().set(1, 0, 0).applyQuaternion(root); const up = v().set(0, 1, 0);
    if (this.spine && (p.lean || p.tilt)) {
      this.spine.getWorldQuaternion(T.q2).premultiply(T.q1.setFromAxisAngle(left, p.lean)).premultiply(q().setFromAxisAngle(fwd, p.tilt));
      setWorld(this.spine, T.q2, k);
    }
    if (this.head && p.lens) {
      const at = this.head.getWorldPosition(v()); at.y += 0.07;
      const want = v().copy(p.lens).sub(at).normalize();
      const now = v().copy(this.face).applyQuaternion(this.head.getWorldQuaternion(q()));
      const turn = q().setFromUnitVectors(now, want);
      if (this.neck) { this.neck.getWorldQuaternion(T.q2).premultiply(q().slerp(turn, 0.4)); setWorld(this.neck, T.q2, k); }
      now.copy(this.face).applyQuaternion(this.head.getWorldQuaternion(q()));
      this.head.getWorldQuaternion(T.q2).premultiply(turn.setFromUnitVectors(now, want)).premultiply(q().setFromAxisAngle(fwd, p.tilt * 0.8));
      setWorld(this.head, T.q2, k);
    }
    const eye = this.head?.getWorldPosition(v()) ?? model.getWorldPosition(v()).addScaledVector(up, 1.5);
    const toward = p.lens ? v().copy(p.lens).sub(eye).setY(0).normalize() : fwd;
    if (p.hold && p.lens) {
      const arm = this.arms[p.hold];
      if (arm) {
        const out = p.hold === 'Left' ? 1 : -1;
        const to = v().copy(p.lens).addScaledVector(up, p.low ? -0.62 : -0.36).addScaledVector(left, out * (p.low ? 0.62 : 0.40)).addScaledVector(toward, p.low ? -0.12 : -0.25);
        this.reach(arm, to, v().copy(up).multiplyScalar(-1).addScaledVector(left, out * 0.6), k);
        const way = v().copy(p.lens).sub(arm.hand.getWorldPosition(v())).normalize();
        this.turn(arm, way.addScaledVector(up, 0.5), v().copy(left).multiplyScalar(-out), k);
        arm.fingers.forEach((f, i) => f.forEach((j, n) => this.bend(j, [0.5, 0.7, 0.4][n] + i * 0.05, 0, k)));
        arm.thumb.forEach((j) => this.bend(j, 0.15, 0, k));
      }
    }
    if (p.peace) {
      const arm = this.arms[p.peace];
      if (arm) {
        const out = p.peace === 'Left' ? 1 : -1;
        const s = arm.upper.getWorldPosition(v());
        // beside the cheek, a little in front
        // raised beside its own shoulder, elbow down by the ribs, so the whole arm can be seen and it is plain whose hand it is
        const to = p.lens
          ? v().copy(s).addScaledVector(left, out * 0.035).addScaledVector(up, p.hold ? 0.015 : 0.05).addScaledVector(toward, 0.19)
          : v().copy(s).addScaledVector(left, out * 0.10).addScaledVector(up, 0.08).addScaledVector(toward, 0.25);
        const elbow = v().copy(up).multiplyScalar(-1).addScaledVector(left, out * (p.lens ? 0.42 : 0.75)).addScaledVector(fwd, -0.2);
        const sign = p.sign ?? 'peace';
        this.reach(arm, to, elbow, k);
        if (sign === 'wave') {
          this.turn(arm, v().copy(up).addScaledVector(left, out * (0.16 + 0.20 * Math.sin((p.time ?? 0) * 5.2))), toward, k);
          arm.fingers.forEach((f, i) => f.forEach((j, n) => this.bend(j, 0.05, n ? 0 : out * (0.13 - i * 0.09), k)));
          arm.thumb.forEach((j) => this.bend(j, -0.1, 0, k));
          return;
        }
        this.turn(arm, v().copy(up).addScaledVector(left, out * 0.22), toward, k);
        const [index, middle, ring, pinky] = arm.fingers;
        // which way round "apart" is depends on the hand
        index?.forEach((j, n) => this.bend(j, 0.03, n ? 0 : out * 0.20, k));
        middle?.forEach((j, n) => this.bend(j, 0.03, n ? 0 : out * -0.20, k));
        ring?.forEach((j, n) => this.bend(j, [1.35, 1.7, 1.0][n], 0, k));
        pinky?.forEach((j, n) => this.bend(j, [1.35, 1.7, 1.0][n], 0, k));
        arm.thumb.forEach((j, n) => this.bend(j, [0.55, 0.55, 0.6][n], 0, k));
      }
    }
  }
}
