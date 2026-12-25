'use client';
// Two dartboards on the right wall. When it is your turn a glowing aim point
// sways gently on the board (like a real hand); press Throw and the dart
// flies to where it was, give or take a little.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Still } from '../Still';
import { DART_NUMBERS, DART_RINGS } from './dartsRules';
import { DART_BULL_Y, DART_PANEL, DART_THROW_DISTANCE, DART_WALL_X, type Station } from './stations';
import type { TableState } from './gameStore';
import { canvas, disposeAll, signTexture, toTexture } from '../atriumTextures';

/** Draws a standard board as a texture. */
function boardTexture(): THREE.CanvasTexture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const mid = S / 2;
    const scale = (S / 2) / DART_RINGS.board;
    ctx.fillStyle = '#0d0d10';
    ctx.fillRect(0, 0, S, S);
    const ring = (r0: number, r1: number, fill: (i: number) => string) => {
      for (let i = 0; i < 20; i++) {
        // Segment i is centred straight up and runs clockwise.
        const a0 = -Math.PI / 2 + ((i - 0.5) * Math.PI) / 10;
        const a1 = a0 + Math.PI / 10;
        ctx.beginPath();
        ctx.arc(mid, mid, r1 * scale, a0, a1);
        ctx.arc(mid, mid, r0 * scale, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = fill(i);
        ctx.fill();
      }
    };
    const plain = (i: number) => (i % 2 === 0 ? '#151515' : '#efe2c2');
    const coloured = (i: number) => (i % 2 === 0 ? '#c4232c' : '#1d8a46');
    ring(DART_RINGS.outerBull, DART_RINGS.tripleIn, plain);
    ring(DART_RINGS.tripleIn, DART_RINGS.tripleOut, coloured);
    ring(DART_RINGS.tripleOut, DART_RINGS.doubleIn, plain);
    ring(DART_RINGS.doubleIn, DART_RINGS.doubleOut, coloured);
    ctx.beginPath();
    ctx.arc(mid, mid, DART_RINGS.outerBull * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#1d8a46';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mid, mid, DART_RINGS.bull * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#c4232c';
    ctx.fill();
    // wire
    ctx.strokeStyle = 'rgba(200,200,210,0.7)';
    ctx.lineWidth = 2;
    for (const r of [DART_RINGS.outerBull, DART_RINGS.tripleIn, DART_RINGS.tripleOut, DART_RINGS.doubleIn, DART_RINGS.doubleOut]) {
      ctx.beginPath();
      ctx.arc(mid, mid, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    // numbers
    ctx.fillStyle = '#f4f1ea';
    ctx.font = `bold ${Math.round(S * 0.055)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    DART_NUMBERS.forEach((n, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 10;
      const r = ((DART_RINGS.doubleOut + DART_RINGS.board) / 2) * scale;
      ctx.fillText(String(n), mid + Math.cos(a) * r, mid + Math.sin(a) * r);
    });
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** The gentle sway of the aim point, in metres, at time t. */
export function aimSway(t: number): [number, number] {
  return [
    Math.sin(t * 1.3) * 0.018 + Math.sin(t * 3.1) * 0.007,
    Math.cos(t * 1.7) * 0.015 + Math.sin(t * 2.6 + 1) * 0.007,
  ];
}

export interface DartAim { x: number; y: number }

/** A dart pointing along local -y (tip at the origin): steel point, barrel, and crossed pink flights. */
function DartModel({ mats }: { mats: { dart: THREE.Material; flight: THREE.Material } }) {
  return (
    <>
      <mesh position={[0, 0.012, 0]} material={mats.dart}>
        <cylinderGeometry args={[0.0018, 0.0004, 0.024, 6]} />
      </mesh>
      <mesh position={[0, 0.045, 0]} material={mats.dart}>
        <cylinderGeometry args={[0.0045, 0.0045, 0.045, 8]} />
      </mesh>
      <mesh position={[0, 0.08, 0]} material={mats.dart}>
        <cylinderGeometry args={[0.0015, 0.0015, 0.03, 6]} />
      </mesh>
      <mesh position={[0, 0.1, 0]} material={mats.flight}>
        <boxGeometry args={[0.032, 0.036, 0.0012]} />
      </mesh>
      <mesh position={[0, 0.1, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.flight}>
        <boxGeometry args={[0.032, 0.036, 0.0012]} />
      </mesh>
    </>
  );
}

interface Props {
  stations: Station[];
  tables: Record<string, TableState>;
  /** The board I am playing at, if any, and whether it is my turn. */
  myStation: string | null;
  myTurn: boolean;
  aim: MutableRefObject<DartAim>;
}

function placeReticle(m: THREE.Mesh | null, visible: boolean, z: number, ax: number, ay: number) {
  if (!m) return;
  m.visible = visible;
  // Board faces -x; its local x (to the player's right) is world +z.
  if (visible) m.position.set(DART_WALL_X - 0.035, DART_BULL_Y + ay, z + ax);
}

function placeFlight(m: THREE.Group | null, f: { t: number; from: THREE.Vector3; to: THREE.Vector3 } | null) {
  if (!m) return;
  m.visible = !!f && f.t < 1;
  if (!f || f.t >= 1) return;
  const k = f.t;
  m.position.lerpVectors(f.from, f.to, k);
  m.position.y += Math.sin(k * Math.PI) * 0.12;
}

export function Darts3D({ stations, tables, myStation, myTurn, aim }: Props) {
  const tex = useMemo(() => boardTexture(), []);
  const sign = useMemo(() => signTexture('DARTS', '#38d6ff'), []);
  const mats = useMemo(() => ({
    // Lit from within a little, like a board under its own lamp (no extra light needed).
    board: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.55 }),
    surround: new THREE.MeshStandardMaterial({ color: '#0e0c12', roughness: 0.9 }),
    panel: new THREE.MeshStandardMaterial({ color: '#141019', roughness: 0.8 }),
    dart: new THREE.MeshStandardMaterial({ color: '#c9ccd6', metalness: 0.9, roughness: 0.25 }),
    flight: new THREE.MeshStandardMaterial({ color: '#ff2e8f', roughness: 0.5, side: THREE.DoubleSide }),
    reticle: new THREE.MeshBasicMaterial({ color: new THREE.Color('#38d6ff').multiplyScalar(2), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }),
    line: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e8f').multiplyScalar(2.5), toneMapped: false }),
  }), [tex]);
  useEffect(() => () => { tex.dispose(); sign.texture.dispose(); disposeAll(Object.values(mats)); }, [tex, sign, mats]);

  const reticle = useRef<THREE.Mesh>(null);
  const flyer = useRef<THREE.Group>(null);
  const flight = useRef<{ key: string; t: number; from: THREE.Vector3; to: THREE.Vector3 } | null>(null);
  const seen = useRef<Record<string, number>>({});

  // A new dart on any board: fly it in.
  useEffect(() => {
    for (const st of stations) {
      const g = tables[st.id]?.game;
      if (g?.kind !== 'darts' || !g.dart) continue;
      const before = seen.current[st.id];
      seen.current[st.id] = g.dart.n;
      if (before === undefined || before === g.dart.n) continue;
      flight.current = {
        key: st.id,
        t: 0,
        from: new THREE.Vector3(DART_WALL_X - DART_THROW_DISTANCE + 0.2, 1.6, st.z + 0.15),
        to: new THREE.Vector3(DART_WALL_X - 0.06, DART_BULL_Y + g.dart.y, st.z + g.dart.x),
      };
    }
  }, [stations, tables]);

  const myZ = stations.find((s) => s.id === myStation)?.z ?? 0;
  useFrame(({ clock }, dt) => {
    const [sx, sy] = aimSway(clock.elapsedTime);
    const a = aim.current;
    const f = flight.current;
    if (f) f.t = Math.min(1, f.t + dt * 3.2);
    placeReticle(reticle.current, !!myStation && myTurn && (!f || f.t >= 1), myZ, a.x + sx, a.y + sy);
    placeFlight(flyer.current, f);
  });

  const panelLen = DART_PANEL.z1 - DART_PANEL.z0;
  const panelZ = (DART_PANEL.z0 + DART_PANEL.z1) / 2;
  return (
    <group>
      {/* the dark wall panel the boards hang on */}
      <mesh position={[DART_WALL_X + 0.05, 2.1, panelZ]} rotation={[0, -Math.PI / 2, 0]} material={mats.panel}>
        <planeGeometry args={[panelLen, 4.2]} />
      </mesh>
      <mesh position={[DART_WALL_X, 3.45, panelZ]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[sign.aspect * 0.5, 0.5]} />
        <meshBasicMaterial map={sign.texture} transparent toneMapped={false} depthWrite={false} />
      </mesh>
      {stations.map((st) => {
        const g = tables[st.id]?.game;
        const hits = g?.kind === 'darts' ? g.s.hits : [];
        return (
          <group key={st.id}>
            <Still>
            <mesh position={[DART_WALL_X - 0.01, DART_BULL_Y, st.z]} rotation={[0, -Math.PI / 2, 0]} material={mats.surround}>
              <circleGeometry args={[DART_RINGS.board + 0.08, 48]} />
            </mesh>
            <mesh position={[DART_WALL_X - 0.025, DART_BULL_Y, st.z]} rotation={[0, -Math.PI / 2, 0]} material={mats.board}>
              <circleGeometry args={[DART_RINGS.board, 64]} />
            </mesh>
            {/* throw line on the floor */}
            <mesh position={[DART_WALL_X - DART_THROW_DISTANCE, 0.004, st.z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.line}>
              <planeGeometry args={[0.04, 0.9]} />
            </mesh>
            </Still>
            {/* darts in the board this turn */}
            {hits.map((h, i) => (
              <group key={i} position={[DART_WALL_X - 0.03, DART_BULL_Y + h.y, st.z + h.x]} rotation={[0.25, 0, Math.PI / 2 + 0.2]}>
                <DartModel mats={mats} />
              </group>
            ))}
          </group>
        );
      })}
      <mesh ref={reticle} rotation={[0, -Math.PI / 2, 0]} material={mats.reticle} visible={false} renderOrder={6}>
        <ringGeometry args={[0.008, 0.013, 24]} />
      </mesh>
      <group ref={flyer} visible={false} rotation={[0, 0, Math.PI / 2]}>
        <DartModel mats={mats} />
      </group>
    </group>
  );
}
