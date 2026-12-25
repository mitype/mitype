'use client';
// Takes the selfie: for one frame the whole picture is drawn again,
// story size, through the same effects as always, and kept as a photo. The
// screen is put back in the same breath, so nothing is seen to change.

import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { EffectComposer } from 'postprocessing';
import { forest } from './forestState';
import { PHOTO, SELFIE_FOV, lensOf, selfie } from './selfie';

const held: { composer: EffectComposer | null } = { composer: null };
/** Effects.tsx hands over the picture pipeline. */
export function keepComposer(c: EffectComposer | null) {
  if (c && c !== held.composer) {
    // behind the finished photo the club stands still, so the phone rests too
    const draw = c.render.bind(c);
    c.render = (dt?: number) => { if (!selfie.card) draw(dt); };
  }
  held.composer = c;
}

/** The picture pipeline in use, if there is one. */
export function currentComposer(): EffectComposer | null { return held.composer; }

/** Draws the photo and copies it onto a canvas of its own. */
function take(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, size: { width: number; height: number }, now: number, t: number): HTMLCanvasElement | null {
  const s = selfie.now;
  const { composer } = held;
  if (!s || !composer) return null;
  const out = document.createElement('canvas');
  out.width = PHOTO.w; out.height = PHOTO.h;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  const was = { ratio: gl.getPixelRatio(), fov: camera.fov, aspect: camera.aspect };
  const l = lensOf(s, now, t);
  try {
    gl.setPixelRatio(1);
    composer.setSize(PHOTO.w, PHOTO.h, false);
    camera.position.set(l.x, l.y, l.z);
    camera.lookAt(l.tx, l.ty, l.tz);
    camera.fov = SELFIE_FOV; camera.aspect = PHOTO.w / PHOTO.h;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    forest.again?.(camera, PHOTO.h);
    composer.render(0);
    ctx.drawImage(gl.domElement, 0, 0, PHOTO.w, PHOTO.h);
  } finally {
    gl.setPixelRatio(was.ratio);
    composer.setSize(size.width, size.height, false);
    camera.fov = was.fov; camera.aspect = was.aspect;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    forest.again?.(camera, size.height * was.ratio);
    composer.render(0);
  }
  return out;
}

export function SelfieCam({ onPhoto }: { onPhoto: (photo: HTMLCanvasElement | null) => void }) {
  const done = useRef('');
  // after the frame has been drawn (1)
  useFrame(({ gl, camera, size, clock }) => {
    const s = selfie.now;
    if (!s?.at || performance.now() < s.at) return;
    const key = `${s.id}:${s.at}`;
    if (done.current === key) return;
    done.current = key;
    let photo: HTMLCanvasElement | null = null;
    try { photo = take(gl, camera as THREE.PerspectiveCamera, size, performance.now(), clock.elapsedTime); } catch { photo = null; }
    onPhoto(photo);
  }, 2);
  return null;
}
