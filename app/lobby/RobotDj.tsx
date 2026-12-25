'use client';
// The DJ: a futuristic robot. Underneath is an ordinary animated character
// rig (so it moves like a person); its body is hidden and rigid robot parts
// are bolted to the bones instead: white ceramic shell, dark chrome frame,
// glowing light strips, a helmet with a sweeping visor and DJ headphones.
//
// After each animation step its hands are aimed (two bone IK) at the decks:
// the right hand scratches the right turntable on the beat, the left works
// the mixer and now and then goes up in the air. The head nods to the music
// and every light pulses with it.

import { joinFigure } from './stillMerge';
import { useMemo, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Character, type FigureExtras } from './Character';
import type { FigureState } from './Avatar';

/** Where the robot's hands work, in its own space (it faces +z, feet at y 0). */
export interface DeckTargets {
  /** Centre of the right turntable's platter (the robot's right is -x). */
  right: THREE.Vector3;
  /** Middle of the mixer. */
  mixer: THREE.Vector3;
  /** Centre of the left turntable's platter. */
  left: THREE.Vector3;
}

const BPM = 122;

// --- materials (shared, made once) -------------------------------------------

const GLOW_CYAN = new THREE.Color('#5fe6ff');
const GLOW_PINK = new THREE.Color('#ff3d9a');

let mats: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  const made = {
    shell: new THREE.MeshPhysicalMaterial({ color: '#eef1f5', metalness: 0.15, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }),
    frame: new THREE.MeshStandardMaterial({ color: '#16181e', metalness: 0.85, roughness: 0.32 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#cfd8e2', metalness: 1, roughness: 0.14 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#05060a', metalness: 0.3, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide }),
    cyan: new THREE.MeshBasicMaterial({ color: GLOW_CYAN.clone().multiplyScalar(2.2), toneMapped: false }),
    pink: new THREE.MeshBasicMaterial({ color: GLOW_PINK.clone().multiplyScalar(2.4), toneMapped: false, side: THREE.DoubleSide }),
  };
  // its colour pulses with the music
  made.cyan.userData.live = true;
  return made;
}
function robotMats() {
  if (!mats) mats = makeMats();
  return mats;
}

// --- building the body ---------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpS = new THREE.Vector3();

function bone(model: THREE.Object3D, name: string): THREE.Object3D | null {
  return model.getObjectByName(name) ?? null;
}

function worldPos(o: THREE.Object3D, out = new THREE.Vector3()) {
  return o.getWorldPosition(out);
}

/**
 * Attaches a part to a bone so that, in the rest pose, it sits at `center`
 * with `rotation` (both in model space), whatever the bone's own axes are.
 */
function attach(b: THREE.Object3D, part: THREE.Object3D, center: THREE.Vector3, rotation = new THREE.Quaternion()) {
  b.updateWorldMatrix(true, false);
  b.getWorldQuaternion(tmpQ);
  b.getWorldScale(tmpS);
  part.position.copy(b.worldToLocal(center.clone()));
  part.quaternion.copy(tmpQ.clone().invert().multiply(rotation));
  part.scale.set(part.scale.x / tmpS.x, part.scale.y / tmpS.y, part.scale.z / tmpS.z);
  b.add(part);
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

/** A capsule from bone a towards bone b, trimmed at both ends. */
function limb(model: THREE.Object3D, a: string, b: string, radius: number, mat: THREE.Material, trim = 0.03) {
  const ba = bone(model, a);
  const bb = bone(model, b);
  if (!ba || !bb) return null;
  const p0 = worldPos(ba);
  const p1 = worldPos(bb);
  const dir = tmpA.subVectors(p1, p0);
  const len = Math.max(dir.length() - trim * 2 - radius * 2, 0.02);
  dir.normalize();
  const part = mesh(new THREE.CapsuleGeometry(radius, len, 6, 16), mat);
  attach(ba, part, p0.clone().lerp(p1, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, dir.clone()));
  return { part, from: p0, to: p1, dir: dir.clone() };
}

function ball(model: THREE.Object3D, at: string, radius: number, mat: THREE.Material) {
  const b = bone(model, at);
  if (!b) return;
  attach(b, mesh(new THREE.SphereGeometry(radius, 20, 14), mat), worldPos(b));
}

/** A thin glowing strip along a limb, on the side facing `side` (model space). */
function strip(model: THREE.Object3D, a: string, b: string, offset: THREE.Vector3, mat: THREE.Material, width = 0.012) {
  const ba = bone(model, a);
  const bb = bone(model, b);
  if (!ba || !bb) return;
  const p0 = worldPos(ba);
  const p1 = worldPos(bb);
  const dir = tmpB.subVectors(p1, p0);
  const len = dir.length() * 0.55;
  dir.normalize();
  attach(ba, mesh(new THREE.BoxGeometry(width, len, width), mat), p0.clone().lerp(p1, 0.5).add(offset), new THREE.Quaternion().setFromUnitVectors(UP, dir.clone()));
}

function hand(model: THREE.Object3D, side: 'Left' | 'Right') {
  const m = robotMats();
  const wrist = bone(model, `${side}Hand`);
  const knuckle = bone(model, `${side}HandMiddle1`);
  if (!wrist || !knuckle) return;
  const p0 = worldPos(wrist);
  const p1 = worldPos(knuckle);
  const dir = tmpA.subVectors(p1, p0);
  const len = dir.length();
  dir.normalize();
  const rot = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone());
  // palm, then a block of fingers past the knuckles
  attach(wrist, mesh(new RoundedBoxGeometry(0.032, len * 1.05, 0.088, 2, 0.01), m.frame), p0.clone().lerp(p1, 0.55), rot);
  attach(wrist, mesh(new RoundedBoxGeometry(0.026, 0.085, 0.082, 2, 0.01), m.shell), p1.clone().addScaledVector(dir, 0.045), rot);
}

function foot(model: THREE.Object3D, side: 'Left' | 'Right') {
  const m = robotMats();
  const ankle = bone(model, `${side}Foot`);
  const toe = bone(model, `${side}Toe_End`) ?? bone(model, `${side}ToeBase`);
  if (!ankle || !toe) return;
  const p0 = worldPos(ankle);
  const p1 = worldPos(toe);
  // A flat boot: from just behind the ankle to the toe, sole on the floor.
  const back = new THREE.Vector3(p0.x, 0.045, p0.z - 0.06);
  const front = new THREE.Vector3(p1.x, 0.045, p1.z + 0.01);
  const dir = front.clone().sub(back);
  const len = dir.length();
  dir.normalize();
  const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  attach(ankle, mesh(new RoundedBoxGeometry(0.105, 0.09, len, 3, 0.03), m.shell), back.clone().lerp(front, 0.5), rot);
  attach(ankle, mesh(new THREE.BoxGeometry(0.11, 0.02, len * 0.98), m.frame), back.clone().lerp(front, 0.5).setY(0.01), rot);
  attach(ankle, mesh(new THREE.BoxGeometry(0.112, 0.008, len * 0.6), m.cyan), back.clone().lerp(front, 0.55).setY(0.028), rot);
}

function head(model: THREE.Object3D): RobotParts['visor'] {
  const m = robotMats();
  const h = bone(model, 'Head');
  const top = bone(model, 'HeadTop_End');
  if (!h) return null;
  const base = worldPos(h);
  const crown = top ? worldPos(top) : base.clone().add(new THREE.Vector3(0, 0.18, 0));
  const c = base.clone().lerp(crown, 0.5).add(new THREE.Vector3(0, 0, 0.012));
  const helmet = new THREE.Group();
  // shell
  const dome = mesh(new THREE.SphereGeometry(0.118, 32, 24), m.shell);
  dome.scale.set(0.94, 1.06, 1.02);
  helmet.add(dome);
  // black glass visor band and the light that sweeps across it
  const band = mesh(new THREE.CylinderGeometry(0.121, 0.116, 0.062, 40, 1, true, -1.25, 2.5), m.glass);
  band.position.y = -0.005;
  helmet.add(band);
  const sweep = new THREE.Group();
  const eye = mesh(new THREE.CylinderGeometry(0.1235, 0.1185, 0.014, 12, 1, true, -0.2, 0.4), m.pink);
  eye.position.y = -0.004;
  sweep.add(eye);
  helmet.add(sweep);
  // chin and jaw plate
  const jaw = mesh(new RoundedBoxGeometry(0.15, 0.05, 0.1, 2, 0.02), m.frame);
  jaw.position.set(0, -0.085, 0.04);
  helmet.add(jaw);
  // headphones with glowing rings, and the band over the top
  for (const sx of [-1, 1]) {
    const cup = mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.04, 28), m.frame);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(sx * 0.122, 0.0, -0.005);
    helmet.add(cup);
    const ring = mesh(new THREE.TorusGeometry(0.043, 0.0055, 8, 32), m.cyan);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(sx * 0.144, 0.0, -0.005);
    helmet.add(ring);
  }
  const strap = mesh(new THREE.TorusGeometry(0.128, 0.011, 8, 32, Math.PI), m.chrome);
  strap.position.set(0, 0.0, -0.01);
  helmet.add(strap);
  // antenna with a light on the tip
  const rod = mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.09, 8), m.chrome);
  rod.position.set(0.085, 0.13, -0.03);
  rod.rotation.z = -0.25;
  helmet.add(rod);
  const tip = mesh(new THREE.SphereGeometry(0.011, 12, 8), m.pink);
  tip.position.set(0.096, 0.175, -0.03);
  helmet.add(tip);
  attach(h, helmet, c);
  return sweep;
}

function torso(model: THREE.Object3D) {
  const m = robotMats();
  const hips = bone(model, 'Hips');
  const spine = bone(model, 'Spine');
  const chest = bone(model, 'Spine2') ?? bone(model, 'Spine1');
  const neck = bone(model, 'Neck');
  const hd = bone(model, 'Head');
  if (!hips || !spine || !chest) return;
  const ph = worldPos(hips);
  const pc = worldPos(chest);
  // pelvis
  attach(hips, mesh(new RoundedBoxGeometry(0.3, 0.15, 0.2, 3, 0.05), m.shell), ph.clone().add(new THREE.Vector3(0, -0.03, 0)));
  attach(hips, mesh(new THREE.BoxGeometry(0.305, 0.018, 0.205), m.frame), ph.clone().add(new THREE.Vector3(0, 0.03, 0)));
  // segmented waist
  for (let i = 0; i < 3; i++) {
    const p = ph.clone().lerp(pc, 0.22 + i * 0.16);
    attach(spine, mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.038, 24), i === 1 ? m.chrome : m.frame), p);
  }
  // chest plate with a glowing core and a backpack with light vents
  const chestCentre = pc.clone().add(new THREE.Vector3(0, 0.03, 0.005));
  attach(chest, mesh(new RoundedBoxGeometry(0.38, 0.3, 0.22, 4, 0.07), m.shell), chestCentre);
  attach(chest, mesh(new THREE.BoxGeometry(0.2, 0.012, 0.012), m.cyan), chestCentre.clone().add(new THREE.Vector3(0, -0.1, 0.112)));
  const core = new THREE.Group();
  const bezel = mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 32), m.chrome);
  const light = mesh(new THREE.CircleGeometry(0.036, 32), m.cyan);
  light.position.z = 0.002;
  core.add(bezel, light);
  attach(chest, core, chestCentre.clone().add(new THREE.Vector3(0, 0.03, 0.111)));
  attach(chest, mesh(new RoundedBoxGeometry(0.24, 0.22, 0.08, 3, 0.025), m.frame), chestCentre.clone().add(new THREE.Vector3(0, 0, -0.13)));
  for (let i = 0; i < 3; i++) {
    attach(chest, mesh(new THREE.BoxGeometry(0.16, 0.01, 0.01), m.pink), chestCentre.clone().add(new THREE.Vector3(0, 0.05 - i * 0.045, -0.172)));
  }
  // neck
  if (neck && hd) {
    const pn = worldPos(neck);
    const phd = worldPos(hd);
    attach(neck, mesh(new THREE.CylinderGeometry(0.038, 0.045, pn.distanceTo(phd) + 0.03, 16), m.chrome), pn.clone().lerp(phd, 0.5));
  }
}

function limbs(model: THREE.Object3D) {
  const m = robotMats();
  for (const side of ['Left', 'Right'] as const) {
    const sx = side === 'Left' ? 1 : -1;
    // shoulder armour
    const arm = bone(model, `${side}Arm`);
    if (arm) {
      const pa = worldPos(arm);
      const pad = mesh(new THREE.SphereGeometry(0.085, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), m.shell);
      pad.scale.set(1.15, 0.95, 1.05);
      attach(arm, pad, pa.clone().add(new THREE.Vector3(sx * 0.01, 0.02, 0)));
      attach(arm, mesh(new THREE.TorusGeometry(0.07, 0.006, 8, 28), m.cyan), pa.clone().add(new THREE.Vector3(0, -0.005, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
    }
    limb(model, `${side}Arm`, `${side}ForeArm`, 0.046, m.shell, 0.02);
    ball(model, `${side}ForeArm`, 0.047, m.chrome);
    limb(model, `${side}ForeArm`, `${side}Hand`, 0.04, m.frame, 0.015);
    strip(model, `${side}ForeArm`, `${side}Hand`, new THREE.Vector3(0, 0.04, 0), m.cyan);
    ball(model, `${side}Hand`, 0.03, m.chrome);
    hand(model, side);
    // legs
    limb(model, `${side}UpLeg`, `${side}Leg`, 0.068, m.shell, 0.02);
    ball(model, `${side}Leg`, 0.058, m.chrome);
    limb(model, `${side}Leg`, `${side}Foot`, 0.052, m.shell, 0.015);
    strip(model, `${side}Leg`, `${side}Foot`, new THREE.Vector3(0, 0, 0.055), m.cyan, 0.014);
    ball(model, `${side}Foot`, 0.04, m.frame);
    foot(model, side);
  }
}

interface RobotParts {
  visor: THREE.Group | null;
}
const partsOf = new WeakMap<THREE.Object3D, RobotParts>();

function dressRobot(model: THREE.Object3D) {
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.visible = false;
  });
  torso(model);
  limbs(model);
  partsOf.set(model, { visor: head(model) });
  // about sixty little parts, drawn as five
  joinFigure(model);
}

// --- moving: hands on the decks ----------------------------------------------

const ik = {
  s: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3(),
  t: new THREE.Vector3(), pole: new THREE.Vector3(), dir: new THREE.Vector3(),
  bend: new THREE.Vector3(), elbow: new THREE.Vector3(),
};

/** Turns bone b so that its child points at target (world space). */
function aim(b: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3) {
  b.updateWorldMatrix(true, true);
  const from = worldPos(child, tmpA).sub(worldPos(b, ik.dir)).normalize();
  const to = tmpB.copy(target).sub(worldPos(b, ik.dir)).normalize();
  if (from.lengthSq() < 1e-6 || to.lengthSq() < 1e-6) return;
  const turn = tmpQ.setFromUnitVectors(from, to);
  const world = b.getWorldQuaternion(tmpQ2).premultiply(turn);
  const parent = b.parent ? b.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
  b.quaternion.copy(parent.multiply(world));
  b.updateWorldMatrix(false, true);
}

/** Two bone IK: shoulder, elbow, wrist reach for target with the elbow towards pole. */
function reach(upper: THREE.Object3D, lower: THREE.Object3D, wrist: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  upper.updateWorldMatrix(true, true);
  const s = worldPos(upper, ik.s);
  const a = s.distanceTo(worldPos(lower, ik.e));
  const b = ik.e.distanceTo(worldPos(wrist, ik.w));
  const toT = ik.t.copy(target).sub(s);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const dir = toT.normalize();
  const bend = ik.bend.copy(pole).sub(s);
  bend.addScaledVector(dir, -bend.dot(dir));
  if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0);
  bend.normalize();
  const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const elbow = ik.elbow.copy(s).addScaledVector(dir, a * cosA).addScaledVector(bend, a * Math.sqrt(1 - cosA * cosA));
  aim(upper, lower, elbow);
  aim(lower, wrist, target);
}

const scratchV = new THREE.Vector3();

function makeExtras(decks: DeckTargets, pulse: (t: number) => number): FigureExtras {
  let clock = 0;
  return {
    dress: dressRobot,
    after(model, dt) {
      clock += dt;
      const t = clock;
      const beat = (t * BPM) / 60;
      const p = pulse(t);
      const hips = bone(model, 'Hips');
      const spine = bone(model, 'Spine1');
      const neck = bone(model, 'Neck');
      const hd = bone(model, 'Head');
      // groove: dip on the beat, lean in over the decks, nod
      if (hips) hips.position.y -= (0.018 + 0.02 * p) * (1 + Math.cos(beat * Math.PI * 2)) * 0.5 / Math.max(hips.parent?.getWorldScale(scratchV).y ?? 1, 1e-3);
      if (spine) spine.rotateX(0.16);
      if (neck) neck.rotateX(-0.05);
      if (hd) {
        hd.rotateX(0.05 + (0.1 + 0.12 * p) * Math.max(0, Math.sin(beat * Math.PI * 2)));
        hd.rotateY(Math.sin(t * 0.37) * 0.18);
      }
      model.updateMatrixWorld(true);

      // right hand scratches the right turntable on the beat
      const rArm = bone(model, 'RightArm');
      const rFore = bone(model, 'RightForeArm');
      const rHand = bone(model, 'RightHand');
      if (rArm && rFore && rHand) {
        const scratch = Math.sin(beat * Math.PI * 2) * 0.045;
        const target = model.localToWorld(scratchV.copy(decks.right).add(new THREE.Vector3(0.03, 0.075, scratch - 0.02)));
        const pole = model.localToWorld(new THREE.Vector3(-0.55, 0.9, -0.35));
        reach(rArm, rFore, rHand, target, pole);
      }
      // left hand: mixer faders, the left deck, and every 16 beats a hand in the air
      const lArm = bone(model, 'LeftArm');
      const lFore = bone(model, 'LeftForeArm');
      const lHand = bone(model, 'LeftHand');
      if (lArm && lFore && lHand) {
        const bar = Math.floor(beat / 4) % 8;
        const inBar = (beat % 4) / 4;
        let target: THREE.Vector3;
        let pole: THREE.Vector3;
        if (bar === 7) {
          // hype: hand up, pumping to the beat
          const pump = Math.max(0, Math.sin(beat * Math.PI * 2)) * 0.08;
          target = new THREE.Vector3(0.32, 2.02 + pump, 0.12);
          pole = new THREE.Vector3(0.8, 1.2, -0.2);
        } else if (bar % 2 === 0) {
          // riding a fader on the mixer
          target = decks.mixer.clone().add(new THREE.Vector3(0.05 + Math.sin(inBar * Math.PI * 2) * 0.04, 0.085, -0.02 + Math.sin(beat * Math.PI) * 0.03));
          pole = new THREE.Vector3(0.6, 0.9, -0.35);
        } else {
          // on the left deck
          target = decks.left.clone().add(new THREE.Vector3(-0.03, 0.08, Math.sin(beat * Math.PI) * 0.03));
          pole = new THREE.Vector3(0.6, 0.9, -0.35);
        }
        reach(lArm, lFore, lHand, model.localToWorld(target), model.localToWorld(pole));
      }

      // lights pulse with the music; the visor light sweeps side to side
      const m = robotMats();
      m.cyan.color.copy(GLOW_CYAN).multiplyScalar(1.6 + p * 1.8);
      m.pink.color.copy(GLOW_PINK).multiplyScalar(1.8 + p * 1.6);
      const parts = partsOf.get(model);
      if (parts?.visor) parts.visor.rotation.y = Math.sin(t * 2.2) * 0.95;
    },
  };
}

/**
 * The robot DJ. `decks` are in the robot's own space; keep `decks` and
 * `pulse` stable (module level), since new ones rebuild the figure.
 */
export function RobotDj({ decks, pulse, stateRef }: {
  decks: DeckTargets;
  pulse: (t: number) => number;
  stateRef: MutableRefObject<FigureState>;
}) {
  const extras = useMemo(() => makeExtras(decks, pulse), [decks, pulse]);
  return <Character id="staff-dj" name="josh" stateRef={stateRef} extras={extras} />;
}
