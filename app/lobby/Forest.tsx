'use client';
// The glowing forest beyond the garden gate. It is its own download, fetched
// only once someone steps outside, and it is grown a few milliseconds at a
// time so nothing ever freezes. The gate opens when it is ready.
//
// Only one world is drawn at a time: deep in the forest the club and the
// terrace are left out, and on the terrace the forest is.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { Quality, SelfState } from './Club';
import { Canoes3D } from './Canoes3D';
import { GATE } from './gardenLayout';
import { growForest, HERE_LAYER, type Forest as Grown } from './forestBuild';
import { AIR, type Gathered } from './forestKit';
import { inCanoe, inForest, walkDistance } from './forestPath';
import { forest } from './forestState';
import { isOutside } from './lobbyMath';

/** Milliseconds of growing per frame. */
const SLICE_MS = 5;
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Leaves things out of the picture without unmounting them (or touching any light, which would make every material be prepared again). */
class Veil {
  private hidden: Array<{ o: THREE.Object3D; mask: number }> | null = null;
  private readonly name: string;
  constructor(name: string) { this.name = name; }
  set(scene: THREE.Scene, on: boolean) {
    if (on === !!this.hidden) return;
    if (!on) {
      for (const { o, mask } of this.hidden ?? []) o.layers.mask = mask;
      this.hidden = null;
      return;
    }
    const list: Array<{ o: THREE.Object3D; mask: number }> = [];
    const walk = (o: THREE.Object3D) => {
      if (o.userData.unveiled) return;
      const d = o as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (d.isMesh || d.isPoints || d.isLine || d.isSprite) { list.push({ o, mask: o.layers.mask }); o.layers.mask = 0; }
      for (const c of o.children) walk(c);
    };
    scene.traverse((o) => { if (o.userData.veil === this.name) walk(o); });
    this.hidden = list;
  }
}

/** Gets the forest's materials ready on the graphics card before anyone sees them. */
async function ready(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, group: THREE.Group) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  let work: Promise<unknown>;
  try { work = gl.compileAsync(group, camera, scene); } finally { gl.setRenderTarget(before); }
  await Promise.race([work, new Promise<void>((done) => { window.setTimeout(done, 15000); })]);
  target.dispose();
}

/**
 * Draws one of everything, a little at a time, before the gate opens. A
 * graphics card finishes preparing a material only when something made of it
 * is really drawn, and a whole forest at once would freeze the picture for
 * seconds. Nothing shows: while the forest is not `here`, every dot of it is
 * thrown away.
 */
class Warmer {
  private list: Array<{ o: THREE.Object3D; mask: number; all: boolean; key: string; size: number }> = [];
  private readonly seen = new Set<string>();
  private lit: Array<{ o: THREE.Object3D; mask: number; all: boolean }> = [];
  private calm = 0;
  private spent = 0;
  constructor(things: THREE.Object3D[]) {
    for (const o of things) {
      const m = o as THREE.Mesh;
      if (!m.geometry) continue;
      const mat = m.material as THREE.ShaderMaterial;
      let size = 0;
      for (const a of Object.values(m.geometry.attributes)) size += (a as THREE.BufferAttribute).array.byteLength;
      const key = `${mat.vertexShader?.length}|${mat.fragmentShader?.length}|${JSON.stringify(mat.defines ?? {})}|${mat.side}|${mat.transparent}|${mat.blending}|${Object.keys(m.geometry.attributes).join()}`;
      this.list.push({ o, mask: o.layers.mask, all: o.frustumCulled, key, size });
      o.layers.mask = 0;
      o.visible = true;
    }
    // new kinds of material first, spread out; then plain uploads
    const kinds = new Set<string>();
    const lead: typeof this.list = [];
    const rest: typeof this.list = [];
    for (const e of this.list) { if (kinds.has(e.key)) rest.push(e); else { kinds.add(e.key); lead.push(e); } }
    this.list = [...lead, ...rest];
  }
  /** Once a frame. False when everything has been drawn. */
  step(dt: number): boolean {
    for (const e of this.lit) { e.o.layers.mask = 0; }
    this.done.push(...this.lit);
    this.lit = [];
    // give a slow frame time to pass before asking for more
    this.calm = dt > 0.06 ? 0 : this.calm + 1;
    if (!this.list.length) { for (const e of this.done) { e.o.layers.mask = e.mask; e.o.frustumCulled = e.all; } return false; }
    // however slow the device, the gate opens in the end
    this.spent += dt;
    if (this.calm < 3 && this.spent < 25) return true;
    let bytes = 0;
    while (this.list.length && bytes < 1.5e6) {
      const e = this.list[0];
      const fresh = !this.seen.has(e.key);
      if (fresh && this.lit.length) break;
      this.list.shift();
      this.seen.add(e.key);
      e.o.layers.mask = e.mask;
      e.o.frustumCulled = false;
      this.lit.push(e);
      bytes += e.size;
      if (fresh) { this.calm = -6; break; }
    }
    return true;
  }
  private readonly done: Array<{ o: THREE.Object3D; mask: number; all: boolean }> = [];
}

/** Keeps the walk smooth: distant plants simplify a little sooner on a device that is working too hard, and come back when it is not. */
interface Pace { ms: number; slow: number; easy: number; reach: number }
function pace(p: Pace, dt: number): number {
  // a hidden tab or a one off hitch says nothing about the device
  if (dt > 0.2) return p.reach;
  p.ms += (dt * 1000 - p.ms) * 0.06;
  p.slow = p.ms > 23 ? p.slow + dt : 0;
  p.easy = p.ms < 18.5 ? p.easy + dt : 0;
  if (p.slow > 1.2) { p.reach = Math.max(0.8, p.reach * 0.95); p.slow = 0; }
  if (p.easy > 7) { p.reach = Math.min(1, p.reach * 1.08); p.easy = 0; }
  return p.reach;
}
interface Stage { grower: Generator<void, Grown> | null; grown: Grown | null; warm: Warmer | null; busy: boolean; clubOut: boolean; pace: Pace; got: Gathered }
function publish(g: Gathered) {
  forest.soft[0] = g.ar; forest.soft[1] = g.ag; forest.soft[2] = g.ab;
  forest.lit[0] = g.lr; forest.lit[1] = g.lg; forest.lit[2] = g.lb;
  forest.from[0] = g.dx; forest.from[1] = g.dy; forest.from[2] = g.dz;
}
function setHere(v: number) { forest.here = v; AIR.here.value = v; }

export default function Forest({ quality, built, selfRef }: { quality: Quality; built: Quality; selfRef: MutableRefObject<SelfState> }) {
  const low = built === 'low';
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const holder = useRef<THREE.Group>(null);
  const stage = useRef<Stage>({ grower: null, grown: null, warm: null, busy: false, clubOut: false, pace: { ms: 16, slow: 0, easy: 0, reach: 1 }, got: { ar: 0, ag: 0, ab: 0, lr: 0, lg: 0, lb: 0, dx: 0, dy: 1, dz: 0 } });
  const veils = useMemo(() => ({ club: new Veil('club'), garden: new Veil('garden') }), []);

  useEffect(() => {
    const st = stage.current;
    return () => {
      veils.club.set(scene, false);
      veils.garden.set(scene, false);
      st.grown?.dispose();
      st.grown = null;
      st.grower = null;
      forest.ready = false;
      forest.warming = false;
      forest.fleet = null;
      forest.gate = 0;
      setHere(0);
    };
  }, [scene, veils]);

  useFrame(({ camera, size, clock }, dt) => {
    const st = stage.current;
    const me = selfRef.current;
    const cam = camera as THREE.PerspectiveCamera;
    if (!st.grown) {
      if (st.busy) return;
      st.grower ??= growForest(low);
      const t0 = performance.now();
      try {
        while (performance.now() - t0 < SLICE_MS) {
          const r = st.grower.next();
          if (!r.done) continue;
          const grown = r.value;
          st.busy = true;
          grown.group.userData.noBake = true;
          setHere(0);
          void ready(gl, scene, cam, grown.group).catch(() => { /* prepared as it is drawn instead */ }).then(() => {
            if (stage.current.grower === null) { grown.dispose(); return; }
            st.grown = grown;
            st.grower = null;
            holder.current?.add(grown.group);
            forest.warming = true;
          });
          break;
        }
      } catch {
        // this device could not grow it: the gate simply stays shut
        st.busy = true;
        forest.failed = true;
      }
      return;
    }

    const g = st.grown;
    if (forest.warming) {
      // the canoes are built the first time they are asked for, so they come along too
      if (!st.warm) { if (!forest.fleet) return; st.warm = new Warmer([...g.sample(), ...(forest.fleet as THREE.Object3D[])]); }
      cam.layers.enable(HERE_LAYER);
      if (!st.warm.step(dt)) {
        st.warm = null;
        forest.warming = false;
        forest.ready = true;
        g.group.visible = false;
        g.sky(0);
      } else g.reflect(gl, scene, cam);
      return;
    }
    const beyond = inForest(me.x, me.z);
    const near = isOutside(me.x) && Math.hypot(me.x - GATE.x, me.z - GATE.z) < (forest.here > 0 ? 17 : 14);
    const want = beyond || near ? 1 : 0;
    if (forest.here !== want) setHere(want ? Math.min(1, forest.here + dt / 1.5) : Math.max(0, forest.here - dt / 1.1));
    const open = beyond || Math.hypot(me.x - GATE.x, me.z - GATE.z) < 5.5 ? 1 : 0;
    forest.gate += (open - forest.gate) * Math.min(1, dt * 1.7);
    if (Math.abs(open - forest.gate) < 0.002) forest.gate = open;
    g.group.visible = forest.here > 0;
    const s = beyond ? (inCanoe(me.x, me.z) ? 99 : walkDistance(me.x, me.z).s) : 0;
    // (a little slack, so standing at the line does not flicker)
    st.clubOut = s > (st.clubOut ? 11 : 14);
    veils.club.set(scene, st.clubOut);
    veils.garden.set(scene, s > 25);
    if (!g.group.visible) return;

    // your own light, for people walking here
    if (beyond) { g.field.at(me.x, 1.1, me.z, st.got); publish(st.got); }
    g.sky(smooth(2, 18, s));
    cam.layers.enable(HERE_LAYER);
    cam.updateMatrixWorld();
    const wet = s > 26;
    g.tick(clock.elapsedTime, cam, (low ? 0.68 : 1) * (quality === built ? 1 : 0.85) * (beyond ? pace(st.pace, dt) : 0.8), wet, size.height * gl.getPixelRatio());
    // after the player has moved the camera (0), before the effects draw the frame (1)
    if (wet) g.reflect(gl, scene, cam);
  }, 0.95);

  return (
    <group ref={holder} userData={{ noBake: true }}>
      <Canoes3D stage={stage} low={low} />
    </group>
  );
}
