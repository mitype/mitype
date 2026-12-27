'use client';
// The canoes you see: the two waiting at the dock and every one out on the
// river. Each takes its light from the plants it is passing.

import { useEffect, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MOST_OUT, bob, canoes } from './canoes';
import { canoeShape, HERE_LAYER, type Forest } from './forestBuild';
import { AIR, AIR_GLSL, Shape, forestMaterial, type Gathered } from './forestKit';
import { buildGiant, giantAge, GIANT_TIME, type Giant } from './forestGiant';
import { CANOES, WATER_Y } from './forestPath';
import { gardenSound } from './gardenAudio';
import { forest } from './forestState';
import { NOISE } from './gardenSky';

/** One waiting, and as many out as may be. */
const FLEET = MOST_OUT + 1;
interface Boat { group: THREE.Group; wake: THREE.Mesh; wood: THREE.ShaderMaterial; lamp: THREE.ShaderMaterial; foam: THREE.ShaderMaterial; seed: number }

/** Ripples that spread behind a moving canoe, and a soft ring round a still one. */
function wakeMaterial(length: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { ...AIR, go: { value: 0 }, mid: { value: length / 2 }, glow: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 q; varying vec3 vP; void main() { q = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      uniform float go; uniform float mid; uniform vec3 glow; varying vec2 q; varying vec3 vP;
      void main() {
        arrive();
        float n = vn(vP.xz * 6.0 + t * 0.4) * 0.6 + vn(vP.xz * 15.0 - t * 0.5) * 0.4;
        float back = mid - q.x;                       // metres behind the bow
        float y = abs(q.y);
        // two arms opening behind the bow, breaking up as they spread
        float arm = back * 0.27 + 0.05;
        float v = exp(-pow((y - arm) / (0.035 + back * 0.022), 2.0)) * smoothstep(0.0, 0.5, back) * exp(-back * 0.30) * smoothstep(0.25, 0.75, n + 0.12);
        // fine ripples between them
        float comb = (0.5 + 0.5 * sin(back * 8.0 + n * 3.0)) * smoothstep(arm, 0.0, y) * smoothstep(mid * 1.8, mid * 2.6, back) * exp(-(back - mid * 2.0) * 0.55) * 0.35;
        // where the hull meets the water
        float hullY = 0.47 * pow(max(0.0, 1.0 - pow(abs(q.x) / mid, 2.6)), 0.75);
        float edge = exp(-pow((y - hullY - 0.03) / 0.045, 2.0)) * step(abs(q.x), mid) * (0.35 + 0.65 * n);
        float a = clamp((v + comb) * go + edge * (0.30 + 0.4 * go), 0.0, 1.0);
        vec3 c = vec3(0.10, 0.20, 0.32) + glow * 0.55;
        gl_FragColor = vec4(throughAir(c, vP, cameraPosition), a * 0.55);
      }`,
  });
}

function build(slot: number, low: boolean, timber: THREE.Texture, seed: number, trash: Array<{ dispose: () => void }>): Boat {
  const c = CANOES[slot];
  const keep = <T extends { dispose: () => void }>(x: T): T => { trash.push(x); return x; };
  const wood = keep(forestMaterial({ map: timber, bump: 0.004, wet: 0.7, tight: 46, sky: 0.8, mover: true, side: THREE.DoubleSide }));
  const group = new THREE.Group();
  const hull = new THREE.Mesh(keep(canoeShape(c.length, c.seats, low).geometry()), wood);
  // a small oil lamp at each end
  const lamps = new Shape();
  for (const e of [1, -1]) lamps.join(new Shape().lathe([[0.012, 0], [0.034, 0.03], [0.045, 0.075], [0.034, 0.12], [0.014, 0.15], [0.002, 0.165]], low ? 10 : 18, () => new THREE.Color('#ffa64a').multiplyScalar(1.05), (k) => 0.42 + 0.5 * Math.exp(-Math.pow((k - 0.4) / 0.25, 2))), new THREE.Matrix4().makeTranslation(e * (c.length / 2 - 0.10), 0.565, 0));
  const lamp = keep(forestMaterial({ self: true, mover: true }));
  const lit = new THREE.Mesh(keep(lamps.geometry()), lamp);
  const foam = keep(wakeMaterial(c.length));
  const wake = new THREE.Mesh(keep(new THREE.PlaneGeometry(c.length * 2.6, 4.4).rotateX(-Math.PI / 2).translate(-c.length * 0.75, 0, 0)), foam);
  wake.renderOrder = 3;
  hull.layers.set(1); lit.layers.set(1); wake.layers.set(HERE_LAYER);
  group.add(hull, lit);
  group.visible = false;
  wake.visible = false;
  return { group, wake, wood, lamp, foam, seed };
}

const got: Gathered = { ar: 0, ag: 0, ab: 0, lr: 0, lg: 0, lb: 0, dx: 0, dy: 1, dz: 0 };
function put(b: Boat, field: Forest['field'], x: number, z: number, a: number, go: number, t: number, show: boolean, warm = 0) {
  b.group.visible = show;
  b.wake.visible = show;
  if (!show) return;
  const m = bob(b.seed, t);
  b.group.position.set(x, WATER_Y + m.y, z);
  b.group.rotation.set(m.roll, -a, m.pitch, 'YXZ');
  b.wake.position.set(x, WATER_Y + 0.008, z);
  b.wake.rotation.y = -a;
  field.at(x, 0.35, z, got);
  const u = b.wood.uniforms;
  // the river's glow, plus the canoe's own two lamps
  (u.mSoft.value as THREE.Vector3).set(got.ar + 0.16 + 0.20 * warm, got.ag + 0.085 + 0.095 * warm, got.ab + 0.035 + 0.028 * warm);
  (u.mLit.value as THREE.Vector3).set(got.lr + 0.10 + 0.14 * warm, got.lg + 0.06 + 0.07 * warm, got.lb + 0.03 + 0.02 * warm);
  (u.mFrom.value as THREE.Vector3).set(got.dx, Math.max(0.25, got.dy), got.dz).normalize();
  (b.foam.uniforms.glow.value as THREE.Vector3).set(got.ar + got.lr, got.ag + got.lg, got.ab + got.lb);
  b.foam.uniforms.go.value = go;
  b.lamp.uniforms.warmth.value = 1 + 0.75 * warm * (0.92 + 0.08 * Math.sin(t * 7));
}

interface Fleet { giant: Giant | null; /** The ride it has already called on. */ called: string; warm: number; root: THREE.Group; boats: Boat[][] | null; trash: Array<{ dispose: () => void }> }

/** The gentle giant, under your canoe (or the one you can see from the bank). */
function passBy(f: Fleet, now: number) {
  if (!f.giant) return;
  const ride = canoes.find(canoes.mine) ?? canoes.rides.find((r) => { const a = giantAge(r.slot, r.id, (now - r.start) / 1000); return a > 0 && a < GIANT_TIME; });
  const sec = ride ? (now - ride.start) / 1000 : 0;
  const age = ride ? giantAge(ride.slot, ride.id, sec) : -1;
  if (!ride || age < 0 || age > GIANT_TIME) { f.giant.mesh.visible = false; return; }
  f.giant.swim(ride.slot, sec, age);
  if (f.called !== ride.id && age > 2.5) { f.called = ride.id; if (ride.id === canoes.mine) gardenSound.current?.giant(); }
}

/** Puts every canoe where it is right now. */
function float(f: Fleet, g: Forest | null, low: boolean, t: number, dt: number) {
  if (!g) { f.root.visible = false; return; }
  f.boats ??= CANOES.map((c) => Array.from({ length: FLEET }, (_, i) => { const b = build(c.id, low, g.timber, c.id * 2.1 + i * 1.7, f.trash); f.root.add(b.group, b.wake); return b; }));
  if (!f.giant) { f.giant = buildGiant(low); f.giant.mesh.layers.set(HERE_LAYER); f.root.add(f.giant.mesh); f.trash.push(f.giant); }
  if (forest.warming) {
    // drawn once out of sight, one of each kind (see Warmer in Forest.tsx)
    if (!forest.fleet) forest.fleet = f.boats.flatMap((l) => l.flatMap((b) => { b.group.visible = true; return [...b.group.children, b.wake]; })).concat(f.giant.mesh);
    f.giant.mesh.visible = true;
    f.root.visible = true;
    return;
  }
  forest.fleet = null;
  if (forest.here <= 0) { f.root.visible = false; return; }
  f.root.visible = true;
  const now = performance.now();
  // your canoe's lamps glow warmer while you talk
  f.warm += (forest.talk - f.warm) * Math.min(1, dt * (forest.talk > f.warm ? 3 : 0.8));
  passBy(f, now);
  for (const c of CANOES) {
    const boats = f.boats[c.id];
    const k = canoes.moored(c.id, now);
    const at = canoes.mooredAt(c.id, now);
    put(boats[0], g.field, at.x, at.z, at.a, k > 0 && k < 1 ? 0.5 : 0, t, k > 0, !canoes.mine && canoes.taken?.startsWith(`canoe-${c.id}-`) ? f.warm : 0);
    const out = canoes.shown(c.id);
    for (let i = 1; i < boats.length; i++) {
      const r = out[i - 1];
      if (!r) { put(boats[i], g.field, 0, 0, 0, 0, t, false); continue; }
      const p = canoes.place(r, now);
      const before = canoes.place(r, now - 400);
      put(boats[i], g.field, p.x, p.z, p.a, Math.min(1, Math.hypot(p.x - before.x, p.z - before.z) / 0.6), t, true, r.id === canoes.mine ? f.warm : 0);
    }
  }
}

export function Canoes3D({ stage, low }: { stage: MutableRefObject<{ grown: Forest | null }>; low: boolean }) {
  const [fleet] = useState<Fleet>(() => ({ giant: null, called: '', warm: 0, root: new THREE.Group(), boats: null, trash: [] }));
  useEffect(() => () => { for (const x of fleet.trash) x.dispose(); }, [fleet]);
  // after the player has moved, so your own canoe never trails behind you
  useFrame(({ clock }, dt) => { float(fleet, stage.current.grown, low, clock.elapsedTime, dt); }, 0.9);
  return <primitive object={fleet.root} />;
}
