'use client';
// Watches how smoothly the club is drawn and asks for a lighter picture when a
// device really cannot keep up. One long pause (a phone waking up, a page in
// the background) says nothing about the device, so only a slow middle frame
// counts. And if a lighter picture does not help (a phone saving its battery
// is held to 30 frames whatever it draws) the sharper one is given back.
// When everything has run smoothly for a while it asks for a finer picture, one
// step at a time, and takes the last step back if that was one too many.

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { inForest } from './forestPath';
import { forest } from './forestState';
import { selfie } from './selfie';

const LOOK_MS = 3000;
/** Slower than about 42 frames a second. */
const SLOW_MS = 23.5;
/** While there is sharpness to spare, smoothness comes first: slower than about 53. */
const SLOW_CRISP_MS = 19;
/** Every frame on time (60 a second), with a little slack. */
const EASY_MS = 17.6;
/** This many looks in a row before trying a finer picture. */
const EASY_LOOKS = 5;

export type World = 'club' | 'forest';

interface Watch { place: World; list: number[]; sum: number; before: number; given: boolean; settle: number; easy: number; tried: boolean; enough: boolean }

/** `crisp`: the picture could still be drawn less finely. `onPlace`: you went into the forest, or came out. */
export function Steady({ crisp, onPlace, onLighter, onSharper, onFiner }: { crisp: boolean; onPlace: (p: World) => void; onLighter: () => boolean; onSharper: () => void; onFiner: () => boolean }) {
  const watch = useRef<Watch>({ place: 'club', list: [], sum: 0, before: 0, given: false, settle: 2500, easy: 0, tried: false, enough: false });
  useFrame(({ camera }, dt) => {
    const w = watch.current;
    const ms = dt * 1000;
    // the two worlds are judged apart (a step past the gate, so standing in it changes nothing)
    const { x, z } = camera.position;
    const place = inForest(x, w.place === 'forest' ? z : z - 1.5) ? 'forest' : 'club';
    if (place !== w.place) {
      Object.assign(w, { place, list: [], sum: 0, before: 0, given: false, settle: 1500, easy: 0, tried: false, enough: false });
      onPlace(place);
      return;
    }
    // while the forest is being made ready, or just after a change, frames are not typical
    if (forest.hitch || selfie.now || ms > 250) { w.list = []; w.sum = 0; w.settle = Math.max(w.settle, 600); return; }
    if (w.settle > 0) { w.settle -= ms; return; }
    w.list.push(ms);
    w.sum += ms;
    if (w.sum < LOOK_MS) return;
    const mid = w.list.sort((a, b) => a - b)[Math.floor(w.list.length / 2)];
    // a few late frames in a hundred are felt too
    const late = w.list.filter((x) => x > 25).length / w.list.length;
    w.list = [];
    w.sum = 0;
    if (w.tried) {
      w.tried = false;
      if (mid > EASY_MS || late > 0.08) { w.enough = true; if (onLighter()) w.settle = 1200; return; }
    }
    if (mid < EASY_MS && late < 0.02) {
      if (!w.enough && ++w.easy >= EASY_LOOKS) { w.easy = 0; if (onFiner()) { w.tried = true; w.settle = 1000; } else w.enough = true; }
      w.before = 0;
      return;
    }
    w.easy = 0;
    if (w.before > 0) {
      const helped = mid < w.before * 0.93;
      w.before = 0;
      if (!helped) { w.given = true; onSharper(); w.settle = 1500; return; }
    }
    if (mid < (crisp ? SLOW_CRISP_MS : SLOW_MS) || w.given) return;
    if (onLighter()) { w.before = mid; w.settle = 1200; }
  });
  return null;
}
