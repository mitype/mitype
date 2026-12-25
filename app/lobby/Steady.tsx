'use client';
// Watches how smoothly the club is drawn and asks for a lighter picture when a
// device really cannot keep up. One long pause (a phone waking up, a page in
// the background) says nothing about the device, so only a slow middle frame
// counts. And if a lighter picture does not help (a phone saving its battery
// is held to 30 frames whatever it draws) the sharper one is given back.

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { forest } from './forestState';
import { selfie } from './selfie';

const LOOK_MS = 3000;
/** Slower than about 42 frames a second. */
const SLOW_MS = 23.5;

interface Watch { list: number[]; sum: number; before: number; given: boolean; settle: number }

export function Steady({ onLighter, onSharper }: { onLighter: () => boolean; onSharper: () => void }) {
  const watch = useRef<Watch>({ list: [], sum: 0, before: 0, given: false, settle: 2500 });
  useFrame((_, dt) => {
    const w = watch.current;
    const ms = dt * 1000;
    // while the forest is being made ready, or just after a change, frames are not typical
    if (forest.hitch || selfie.now || ms > 250) { w.list = []; w.sum = 0; w.settle = Math.max(w.settle, 600); return; }
    if (w.settle > 0) { w.settle -= ms; return; }
    w.list.push(ms);
    w.sum += ms;
    if (w.sum < LOOK_MS) return;
    const mid = w.list.sort((a, b) => a - b)[Math.floor(w.list.length / 2)];
    w.list = [];
    w.sum = 0;
    if (w.before > 0) {
      const helped = mid < w.before * 0.93;
      w.before = 0;
      if (!helped) { w.given = true; onSharper(); w.settle = 1500; return; }
    }
    if (mid < SLOW_MS || w.given) return;
    if (onLighter()) { w.before = mid; w.settle = 1200; }
  });
  return null;
}
