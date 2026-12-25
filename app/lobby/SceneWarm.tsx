'use client';
// Gets the graphics card ready before the room is shown.
//
// Every material, and every camera effect, has to be prepared once by the
// graphics card, in two halves: its program is written, and then it is fitted
// to the kind of picture it is drawn into, which happens the first time it is
// really drawn. Left alone, all of that lands on the first few frames and the
// page freezes for many seconds on a first visit. So, behind the loading
// screen: things that never move are joined together (Still.tsx), all programs
// are asked for at once, in the background, and one thing of each kind is drawn
// out of sight as soon as its program is there. The two halves are done by
// different parts of the machine, so they overlap; and nothing more is asked of
// the graphics card until it has finished the last piece, so the page never
// freezes. The club's programs are asked for early, while the garden still grows.

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { settleStill } from './Still';
import { makeKin } from './oneSurface';
import { currentComposer } from './SelfieCam';

/** However slow a device is, the room opens after this long. */
const LONGEST_MS = 25000;
const FRAMES_FIRST = 4;
/** Used by nothing else. */
const WARM_LAYER = 30;

const pause = (ms: number) => new Promise<void>((done) => { window.setTimeout(done, ms); });
/** The next time the screen is ready for a picture (or soon, if the page is hidden). */
const breath = () => new Promise<void>((done) => {
  let over = false;
  const go = () => { if (!over) { over = true; done(); } };
  requestAnimationFrame(go);
  window.setTimeout(go, 250);
});

/** The library keeps these at hand, but nothing here draws with them. */
const UNUSED = new Set(['KawaseBlurMaterial', 'CopyMaterial', 'AdaptiveLuminanceMaterial']);
type Pass = { fullscreenMaterial?: THREE.Material; screen?: THREE.Mesh | null };
/** The materials of the camera effects, wherever the passes keep them. */
export function effectMaterials(passes: readonly object[]): Array<{ mat: THREE.Material; last: boolean }> {
  const found = new Map<THREE.Material, boolean>();
  passes.forEach((pass, i) => {
    const seen = new Set<object>();
    const add = (m: THREE.Material) => { if (!found.has(m) && !UNUSED.has(m.name)) found.set(m, i === passes.length - 1 && m === (pass as Pass).fullscreenMaterial); };
    const look = (o: unknown, deep: number) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      // (measures the picture's brightness, which our tone mapping never asks for)
      if ((o as { name?: string }).name === 'ToneMappingEffect') return;
      if ((o as THREE.Material).isMaterial) { add(o as THREE.Material); return; }
      if ((o as THREE.Object3D).isObject3D || (o as THREE.Texture).isTexture || ArrayBuffer.isView(o) || o instanceof THREE.WebGLRenderer || deep <= 0) return;
      // passes keep their own material behind a getter
      const own = (o as Pass).fullscreenMaterial;
      if (own?.isMaterial) add(own);
      const list = Array.isArray(o) ? o : o instanceof Map || o instanceof Set ? [...o.values()] : Object.values(o);
      for (const v of list) look(v, deep - 1);
    };
    look(pass, 4);
  });
  return [...found].map(([mat, last]) => ({ mat, last }));
}

/** Asks for every program at once, in the background. Resolves when they are all written. */
async function write(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, effectsToo: boolean): Promise<void> {
  // The room is drawn into an off screen picture before the effects, and
  // materials are prepared for the kind of picture they will be drawn into.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  // the effects are drawn on one big triangle with nothing but corners
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  quad.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const before = gl.getRenderTarget();
  const work: Array<Promise<unknown>> = [];
  // the pieces that were joined are only kept to be tapped: nobody needs their old materials
  const plain = new THREE.MeshBasicMaterial();
  const kept: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
  scene.traverse((o) => { if (o.userData.joined) { const m = o as THREE.Mesh; kept.push([m, m.material]); m.material = plain; } });
  try {
    gl.setRenderTarget(target);
    work.push(gl.compileAsync(scene, camera));
    const flat = new THREE.Camera();
    const effects = effectsToo ? effectMaterials(currentComposer()?.passes ?? []) : [];
    for (const last of [false, true]) {
      const set = new THREE.Scene();
      for (const e of effects) if (e.last === last) set.add(new THREE.Mesh(quad, e.mat));
      // only the last one is drawn straight to the screen
      gl.setRenderTarget(last ? null : target);
      if (set.children.length) work.push(gl.compileAsync(set, flat));
    }
  } finally {
    gl.setRenderTarget(before);
    for (const [m, mat] of kept) m.material = mat;
  }
  try { await Promise.all(work); } finally {
    target.dispose();
    quad.dispose();
    plain.dispose();
  }
}

/** The graphics card has finished everything asked of it so far. Never holds the page up. */
async function finished(gl: THREE.WebGLRenderer, until: number): Promise<void> {
  const ctx = gl.getContext() as WebGL2RenderingContext;
  const sign = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sign) return;
  ctx.flush();
  do await breath(); while (performance.now() < until && !ctx.isContextLost() && ctx.getSyncParameter(sign, ctx.SYNC_STATUS) !== ctx.SIGNALED);
  ctx.deleteSync(sign);
}

/** Its program has been written (or nothing is known about it, and drawing it will tell). */
function written(gl: THREE.WebGLRenderer, mat: THREE.Material): boolean {
  const props = gl.properties.get(mat) as { programs?: Map<string, { isReady?: () => boolean }> };
  if (!props.programs?.size) return true;
  for (const p of props.programs.values()) if (p.isReady && !p.isReady()) return false;
  return true;
}

type Drawn = THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; morphTargetInfluences?: number[] };

/** One thing of every kind there is to draw, hidden ones too (the plain floor, a cup, the game markers). */
function oneOfEach(scene: THREE.Scene, known: ReadonlySet<string>): Array<{ o: Drawn; kind: string }> {
  const kinds = new Set<string>(known);
  const out: Array<{ o: Drawn; kind: string }> = [];
  scene.traverse((o) => {
    const d = o as Drawn;
    if (!(d.isMesh || d.isPoints || d.isLine || d.isSprite) || !d.geometry || Array.isArray(d.material) || d.userData.joined) return;
    const kind = `${d.material.uuid}|${d.isInstancedMesh ? 'i' : ''}${d.isSkinnedMesh ? 's' : ''}${d.morphTargetInfluences ? 'm' : ''}|${Object.keys(d.geometry.attributes).join()}`;
    if (kinds.has(kind)) return;
    kinds.add(kind);
    out.push({ o: d, kind });
  });
  return out;
}

/** Draws them, a few at a time and as soon as each is written, into the very picture the room will be drawn into. */
async function fit(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, known: Set<string>, until: number, alive: () => boolean, onStep?: (k: number) => void): Promise<void> {
  const composer = currentComposer();
  if (!composer) return;
  let left = oneOfEach(scene, known);
  const total = Math.max(1, left.length);
  const eye = camera.clone() as THREE.Camera;
  eye.layers.set(WARM_LAYER);
  const lamps: THREE.Object3D[] = [];
  scene.traverse((o) => { if ((o as THREE.Light).isLight) { lamps.push(o); o.layers.enable(WARM_LAYER); } });
  const background = scene.background;
  try {
    let few = 2;
    while (left.length && alive() && performance.now() < until) {
      const now: typeof left = []; const later: typeof left = [];
      for (const e of left) (now.length < few && written(gl, e.o.material as THREE.Material) ? now : later).push(e);
      if (!now.length) { await breath(); continue; }
      const t0 = performance.now();
      const undo: Array<() => void> = [];
      for (const { o, kind } of now) {
        known.add(kind);
        const culled = o.frustumCulled;
        const mask = o.layers.mask;
        o.frustumCulled = false;
        o.layers.enable(WARM_LAYER);
        undo.push(() => { o.frustumCulled = culled; o.layers.mask = mask; });
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) { const q = p; q.visible = true; undo.push(() => { q.visible = false; }); }
      }
      const before = gl.getRenderTarget();
      scene.background = null;
      try { gl.setRenderTarget(composer.inputBuffer); gl.render(scene, eye); } finally {
        gl.setRenderTarget(before);
        scene.background = background;
        for (let i = undo.length - 1; i >= 0; i--) undo[i]();
      }
      left = later;
      onStep?.(Math.min(1, 1 - left.length / total));
      await finished(gl, until);
      // a card that remembers them from last time flies through this
      few = performance.now() - t0 < 45 ? Math.min(24, few * 2) : 1;
    }
  } finally {
    for (const l of lamps) l.layers.disable(WARM_LAYER);
  }
}

/** `early`: the club is there, the garden still grows. `go`: everything has loaded. `onWarm`: drawing may start. `onShown`: the first frames are done. `onStep`: how far along, 0 to 1. */
export function SceneWarm({ early, go, onWarm, onShown, onStep }: { early: boolean; go: boolean; onWarm: () => void; onShown: () => void; onStep: (k: number) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const frames = useRef(0);
  /** What has been prepared, and the early half of the work while it is still going on. */
  const known = useRef(new Set<string>());
  const begun = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!early) return;
    // a moment for the last pieces to take their places
    let gone = false;
    const t = window.setTimeout(() => {
      settleStill();
      makeKin(scene);
      const work = write(gl, scene, camera, true);
      begun.current = Promise.all([work, fit(gl, scene, camera, known.current, performance.now() + LONGEST_MS, () => !gone, (k) => onStep(k * 0.8))]).catch(() => { /* asked for again below */ });
    }, 60);
    return () => { gone = true; window.clearTimeout(t); };
  }, [early, gl, scene, camera, onStep]);
  useEffect(() => {
    if (!go) return;
    let gone = false;
    (async () => {
      await pause(60);
      if (gone) return;
      settleStill();
      makeKin(scene);
      const until = performance.now() + LONGEST_MS;
      try {
        const all = write(gl, scene, camera, true);
        await Promise.race([begun.current, pause(LONGEST_MS)]);
        if (gone) return;
        await Promise.all([Promise.race([all, pause(LONGEST_MS)]), fit(gl, scene, camera, known.current, until, () => !gone, (k) => onStep(0.8 + k * 0.2))]);
      } catch { /* it will be prepared as it is drawn instead */ }
      if (!gone) onWarm();
    })();
    return () => { gone = true; };
  }, [go, gl, scene, camera, onWarm, onStep]);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === FRAMES_FIRST) onShown();
  });
  return null;
}
