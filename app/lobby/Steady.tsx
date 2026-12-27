'use client';
// Watches how smoothly the club is drawn (steadyJudge.ts decides) and asks for a
// lighter or a finer picture.

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { inForest } from './forestPath';
import { forest } from './forestState';
import { selfie } from './selfie';
import { Judge } from './steadyJudge';

export type World = 'club' | 'forest';

/** `crisp`: the picture could still be drawn less finely. `onPlace`: you went into the forest, or came out. `onUndo`: takes that many changes back. The others answer false when there is nothing to change. */
export function Steady({ crisp, onPlace, onLighter, onUndo, onFiner }: { crisp: boolean; onPlace: (p: World) => void; onLighter: (far: boolean) => boolean; onUndo: (steps: number) => void; onFiner: () => boolean }) {
  const watch = useRef<{ place: World; judge: Judge | null }>({ place: 'club', judge: null });
  useFrame(({ camera }, dt) => {
    const w = watch.current;
    w.judge ??= new Judge();
    // the two worlds are judged apart (a step past the gate, so standing in it changes nothing)
    const { x, z } = camera.position;
    const place = inForest(x, w.place === 'forest' ? z : z - 1.5) ? 'forest' : 'club';
    if (place !== w.place) { watch.current = { place, judge: new Judge(1500) }; onPlace(place); return; }
    const anyway = w.judge.countsAnyway(dt * 1000);
    if (selfie.now || (forest.hitch && !anyway)) { w.judge.skip(); return; }
    const v = w.judge.see(dt * 1000, crisp);
    if (v === 'undo') onUndo(w.judge.back);
    else if (v === 'finer') { if (!onFiner()) w.judge.noMore(v); } else if (v && !onLighter(v === 'far') && w.judge.noMore(v) === 'undo') onUndo(w.judge.back);
  });
  return null;
}
