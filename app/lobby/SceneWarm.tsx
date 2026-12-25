'use client';
// Gets the graphics card ready before the room is shown.
//
// Every material, and every camera effect, has to be prepared once by the
// graphics card, in two halves: its program is written, and then it is fitted
// to the kind of picture it is drawn into, which happens the first time it is
// really drawn. Left alone, all of that lands on the first few frames and the
// page freezes for many seconds on a first visit. So, behind the loading
// screen: things that never move are joined together (Still.tsx), all programs
// are asked for at once, in the background, and then one thing of each kind is
// drawn out of sight, a few at a time, so the page keeps breathing.

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { settleStill } from './Still';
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

/** The materials of the camera effects, wherever the passes keep them. */
export function effectMaterials(passes: readonly object[]): Array<{ mat: THREE.Material; last: boolean }> {
  const found = new Map<THREE.Material, boolean>();
  passes.forEach((pass, i) => {
    const seen = new Set<object>();
    const look = (o: unknown, deep: number) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if ((o as THREE.Material).isMaterial) { if (!found.has(o as THREE.Material)) found.set(o as THREE.Material, i === passes.length - 1 && o === (pass as { fullscreenMaterial?: unknown }).fullscreenMaterial); return; }
      if ((o as THREE.Object3D).isObject3D || (o as THREE.Texture).isTexture || ArrayBuffer.isView(o) || (o as { isWebGLRenderer?: boolean }).isWebGLRenderer || o instanceof THREE.WebGLRenderer || deep <= 0) return;
      const list = Array.isArray(o) ? o : o instanceof Map || o instanceof Set ? [...o.values()] : Object.values(o);
      for (const v of list) look(v, deep - 1);
    };
    look(pass, 4);
  });
  return [...found].map(([mat, last]) => ({ mat, last }));
}

/** Asks for every program at once, in the background. */
async function write(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  // The room is drawn into an off screen picture before the effects, and
  // materials are prepared for the kind of picture they will be drawn into.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const quad = new THREE.PlaneGeometry(2, 2);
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
    const effects = effectMaterials(currentComposer()?.passes ?? []);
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
  await Promise.all(work);
  target.dispose();
  quad.dispose();
  plain.dispose();
}

type Drawn = THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; morphTargetInfluences?: number[] };

/** One thing of every kind there is to draw, hidden ones too (the plain floor, a cup, the game markers). */
function oneOfEach(scene: THREE.Scene): Drawn[] {
  const kinds = new Set<string>();
  const out: Drawn[] = [];
  scene.traverse((o) => {
    const d = o as Drawn;
    if (!(d.isMesh || d.isPoints || d.isLine || d.isSprite) || !d.geometry || Array.isArray(d.material) || d.userData.joined) return;
    const kind = `${d.material.uuid}|${d.isInstancedMesh ? 'i' : ''}${d.isSkinnedMesh ? 's' : ''}${d.morphTargetInfluences ? 'm' : ''}|${Object.keys(d.geometry.attributes).join()}`;
    if (kinds.has(kind)) return;
    kinds.add(kind);
    out.push(d);
  });
  return out;
}

/** Draws them, a few at a time, into the very picture the room will be drawn into. */
async function fit(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, until: number, alive: () => boolean, onStep: (k: number) => void): Promise<void> {
  const composer = currentComposer();
  if (!composer) return;
  const all = oneOfEach(scene);
  const eye = camera.clone() as THREE.Camera;
  eye.layers.set(WARM_LAYER);
  const lamps: THREE.Object3D[] = [];
  scene.traverse((o) => { if ((o as THREE.Light).isLight) { lamps.push(o); o.layers.enable(WARM_LAYER); } });
  const background = scene.background;
  try {
    let at = 0;
    let few = 2;
    while (at < all.length && alive() && performance.now() < until) {
      const t0 = performance.now();
      const undo: Array<() => void> = [];
      for (const o of all.slice(at, at + few)) {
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
      at += few;
      onStep(Math.min(1, at / all.length));
      await breath();
      // a card that remembers them from last time flies through this
      few = performance.now() - t0 < 40 ? Math.min(24, few * 2) : Math.max(1, few >> 1);
    }
  } finally {
    for (const l of lamps) l.layers.disable(WARM_LAYER);
  }
}

/** `go`: everything has loaded. `onWarm`: drawing may start. `onShown`: the first frames are done. `onStep`: how far along, 0 to 1. */
export function SceneWarm({ go, onWarm, onShown, onStep }: { go: boolean; onWarm: () => void; onShown: () => void; onStep: (k: number) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const frames = useRef(0);
  useEffect(() => {
    if (!go) return;
    let gone = false;
    (async () => {
      await pause(60);
      if (gone) return;
      settleStill();
      const until = performance.now() + LONGEST_MS;
      try {
        await Promise.race([write(gl, scene, camera), pause(LONGEST_MS)]);
        if (!gone) await fit(gl, scene, camera, until, () => !gone, onStep);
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
