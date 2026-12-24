'use client';
// Gets the graphics card ready before the room is shown.
//
// Every material has to be prepared once by the graphics card. Left alone, that
// happens the first time each one is drawn, and on a first visit the page can
// freeze for many seconds. Here it is asked for all at once, in the background,
// while the loading screen is up. Nothing is drawn until it is done, then a few
// frames are drawn behind the loading screen (they send the pictures to the
// card) and only then does the room appear.

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

/** However slow a device is, the room opens after this long. */
const LONGEST_MS = 25000;
const FRAMES_FIRST = 4;

const pause = (ms: number) => new Promise<void>((done) => { window.setTimeout(done, ms); });

async function prepare(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  // The room is drawn into an off screen picture before the effects, and
  // materials are prepared for the kind of picture they will be drawn into.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  let work: Promise<unknown>;
  try { work = gl.compileAsync(scene, camera); } finally { gl.setRenderTarget(before); }
  await Promise.race([work, pause(LONGEST_MS)]);
  target.dispose();
}

/** `go`: everything has loaded. `onWarm`: drawing may start. `onShown`: the first frames are done. */
export function SceneWarm({ go, onWarm, onShown }: { go: boolean; onWarm: () => void; onShown: () => void }) {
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
      try { await prepare(gl, scene, camera); } catch { /* it will be prepared as it is drawn instead */ }
      if (!gone) onWarm();
    })();
    return () => { gone = true; };
  }, [go, gl, scene, camera, onWarm]);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === FRAMES_FIRST) onShown();
  });
  return null;
}
