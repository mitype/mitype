'use client';
// Local testing only (dev server), ignored in production builds:
//   /lobby?bots=1      a row of sample people, each showing one move, so every
//                      animation can be checked at once
//   /lobby?bots=crowd  the same people placed naturally (dancing, at the bar,
//                      on the sofas, at a chess table), for looking at the room

import { useMemo, useRef, type MutableRefObject } from 'react';
import { NameTag, TAG_HEIGHT, type FigureState } from './Avatar';
import { Character } from './Character';
import { CHARACTERS, type AnimCode } from './lobbyMath';
import { SEATS } from './clubLayout';
import { stationById } from './games/gameStore';

interface Sample { label: string; a: AnimCode; d?: boolean; g?: number; m?: boolean; k?: number; h?: number }

const SAMPLES: Sample[] = [
  { label: 'Idle', a: 'i' },
  { label: 'Walk', a: 'w' },
  { label: 'Run', a: 'r' },
  { label: 'Sit', a: 's', h: 0.51 },
  { label: 'Sit and wave', a: 's', g: 1, h: 0.51 },
  { label: 'Wave', a: 'i', g: 1 },
  { label: 'Clap', a: 'i', g: 2 },
  { label: 'Cheer', a: 'i', g: 3 },
  { label: 'Drink', a: 'i', d: true },
  { label: 'Hip hop', a: 'i', m: true, k: 0 },
  { label: 'Shimmy', a: 'i', m: true, k: 1 },
  { label: 'Silly', a: 'i', m: true, k: 2 },
  { label: 'Samba', a: 'i', m: true, k: 3 },
  { label: 'Walk with drink', a: 'w', d: true },
];

export function testBotsWanted(): boolean {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return false;
  const v = new URLSearchParams(window.location.search).get('bots');
  return v === '1' || v === 'crowd';
}

function crowdWanted(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('bots') === 'crowd';
}

interface Placed { x: number; z: number; r: number; s: Sample }

/** Natural places for the crowd. Facing: r turns the body to face (sin r, cos r). */
function crowd(): Placed[] {
  const out: Placed[] = [];
  const seat = (id: string, s: Sample) => {
    const st = SEATS.find((q) => q.id === id);
    if (st) out.push({ x: st.x, z: st.z, r: st.r, s: { ...s, a: 's', h: st.height } });
  };
  // dancing in front of the stage, facing the DJ
  const moves = [0, 1, 3, 2, 1, 0, 3];
  [[-2.6, -0.9], [-1.2, -1.4], [0.3, -0.8], [1.6, -1.3], [2.8, -0.6], [-0.6, 0.5], [1.1, 0.7]].forEach(([x, z], i) => {
    out.push({ x, z, r: Math.PI + (i % 3 - 1) * 0.25, s: { label: '', a: 'i', m: true, k: moves[i] } });
  });
  // at the bar
  seat('stool-1', { label: '', a: 's', d: true });
  seat('stool-3', { label: '', a: 's', g: 4 });
  out.push({ x: -8.3, z: 3.6, r: -Math.PI / 2 + 0.3, s: { label: '', a: 'i', d: true } });
  // the lounge
  seat('sofa-0-0', { label: '', a: 's', d: true });
  seat('sofa-0-1', { label: '', a: 's', g: 4 });
  seat('pouf-0-0', { label: '', a: 's' });
  // a game of chess
  const chess = stationById('chess-1');
  for (const sp of chess?.spots ?? []) {
    if (sp.seat != null) out.push({ x: sp.x, z: sp.z, r: sp.r, s: { label: '', a: 's', h: sp.seat } });
  }
  // two people talking by the pool table
  out.push({ x: 2.4, z: 12.2, r: 0.9, s: { label: '', a: 'i', g: 4 } });
  out.push({ x: 3.1, z: 12.75, r: 0.9 + Math.PI, s: { label: '', a: 'i', d: true } });
  return out;
}

export function TestBots() {
  if (crowdWanted()) {
    return (
      <>
        {crowd().map((p, i) => <Bot key={`c${i}`} index={i} sample={p.s} place={p} />)}
      </>
    );
  }
  return (
    <>
      {SAMPLES.map((s, i) => <Bot key={s.label} index={i} sample={s} />)}
    </>
  );
}

function Bot({ index, sample, place }: { index: number; sample: Sample; place?: Placed }) {
  // A row in front of the stage steps, everyone facing the door (or a placed spot).
  const x = place ? place.x : (index - (SAMPLES.length - 1) / 2) * 1.05;
  const z = place ? place.z : -1.6 + (index % 2) * 0.5;
  const facing = place ? place.r : 0;
  const state: MutableRefObject<FigureState> = useRef<FigureState>({
    a: sample.a, d: !!sample.d, e: sample.g === 1, m: !!sample.m, h: sample.h ?? 0, g: sample.g ?? 0, k: sample.k ?? 0,
  });
  const id = useMemo(() => `bot-${CHARACTERS[index % CHARACTERS.length]}-${index}`, [index]);
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]} userData={{ noBake: true }}>
      <Character id={id} stateRef={state} name={CHARACTERS[index % CHARACTERS.length]} />
      {sample.label && (
        <group position={[0, sample.a === 's' ? 0.51 + 1.32 - TAG_HEIGHT : 0, 0]}>
          <NameTag text={sample.label} />
        </group>
      )}
    </group>
  );
}
