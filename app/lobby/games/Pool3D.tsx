'use client';
// The pool table, its balls, and the cue. Shots replay from the shared
// starting position on every screen (see poolGame.ts), then the balls settle
// at the shooter's final positions.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { Still } from '../Still';
import { BALL_R, POCKETS, TABLE, simulateShot, type ShotResult } from './poolGame';
import { POOL_TABLE_POS } from './stations';
import type { TableState } from './gameStore';
import { canvas, disposeAll, toTexture } from '../atriumTextures';

const BALL_COLOURS = ['#f4f1ea', '#f2c230', '#2f5fd1', '#d8342c', '#6b3fa0', '#f07c22', '#1f8a4c', '#7a2230', '#141414'];
const CLOTH_Y = POOL_TABLE_POS.height;

function ballTexture(n: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 128);
  if (ctx) {
    const colour = n === 0 ? BALL_COLOURS[0] : BALL_COLOURS[n > 8 ? n - 8 : n];
    if (n > 8) {
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 34, 256, 60);
    } else {
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 256, 128);
    }
    if (n > 0) {
      for (const cx of [64, 192]) {
        ctx.fillStyle = '#f4f1ea';
        ctx.beginPath();
        ctx.arc(cx, 64, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.font = 'bold 24px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n), cx, 65);
      }
    }
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Where to aim: a direction on the table (unit vector), shared with the HUD and camera. */
export interface PoolAim { dx: number; dz: number; power: number }

interface Props {
  table: TableState;
  myTurn: boolean;
  aim: MutableRefObject<PoolAim>;
  /** Tells the HUD when a shot is rolling. */
  onRolling: (rolling: boolean) => void;
}

function setBallPositions(meshes: Array<THREE.Mesh | null>, frame: ArrayLike<number>, spin: Float64Array, prev: Float64Array) {
  for (let i = 0; i < 16; i++) {
    const m = meshes[i];
    if (!m) continue;
    const x = frame[i * 3];
    const z = frame[i * 3 + 1];
    const potted = frame[i * 3 + 2] > 0;
    m.visible = !potted;
    // Roll the ball the way it travelled.
    const dx = x - prev[i * 2];
    const dz = z - prev[i * 2 + 1];
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 1e-6 && dist < 0.5) {
      spin[i] += dist / BALL_R;
      m.rotation.set(0, Math.atan2(dx, dz), 0);
      m.rotateX(spin[i]);
    }
    prev[i * 2] = x;
    prev[i * 2 + 1] = z;
    m.position.set(x, CLOTH_Y + BALL_R, z);
  }
}

function placeCue(cue: THREE.Group | null, visible: boolean, x: number, z: number, aim: PoolAim, t: number) {
  if (!cue) return;
  cue.visible = visible;
  if (!visible) return;
  const pull = 0.06 + aim.power * 0.18 + Math.sin(t * 4) * 0.01;
  cue.position.set(x - aim.dx * (BALL_R + pull), CLOTH_Y + BALL_R + 0.02, z - aim.dz * (BALL_R + pull));
  cue.rotation.set(0, Math.atan2(aim.dx, aim.dz), 0);
}

function placeGuide(line: THREE.Line | null, visible: boolean, x: number, z: number, aim: PoolAim, balls: ArrayLike<number>) {
  if (!line) return;
  line.visible = visible;
  if (!visible) return;
  // Run the aim line to the first ball or cushion it would meet.
  let reach = 1.2;
  for (let b = 1; b < 16; b++) {
    if (balls[b * 3 + 2]) continue;
    const ox = balls[b * 3] - x;
    const oz = balls[b * 3 + 1] - z;
    const along = ox * aim.dx + oz * aim.dz;
    if (along <= 0) continue;
    const off2 = ox * ox + oz * oz - along * along;
    const hit2 = (BALL_R * 2) * (BALL_R * 2);
    if (off2 > hit2) continue;
    reach = Math.min(reach, along - Math.sqrt(hit2 - off2));
  }
  const pos = line.geometry.attributes.position as THREE.BufferAttribute;
  pos.setXYZ(0, x, CLOTH_Y + 0.004, z);
  pos.setXYZ(1, x + aim.dx * reach, CLOTH_Y + 0.004, z + aim.dz * reach);
  pos.needsUpdate = true;
  line.geometry.computeBoundingSphere();
}

export function Pool3D({ table, myTurn, aim, onRolling }: Props) {
  const textures = useMemo(() => Array.from({ length: 16 }, (_, n) => ballTexture(n)), []);
  const ballMats = useMemo(() => textures.map((map) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })), [textures]);
  const mats = useMemo(() => ({
    cloth: new THREE.MeshStandardMaterial({ color: '#1d4f86', roughness: 0.9 }),
    rail: new THREE.MeshPhysicalMaterial({ color: '#1a1420', roughness: 0.3, clearcoat: 1 }),
    cushion: new THREE.MeshStandardMaterial({ color: '#173f6c', roughness: 0.85 }),
    pocket: new THREE.MeshBasicMaterial({ color: '#050505' }),
    leg: new THREE.MeshStandardMaterial({ color: '#25202c', metalness: 0.7, roughness: 0.3 }),
    cue: new THREE.MeshStandardMaterial({ color: '#d9b77a', roughness: 0.4 }),
    cueTip: new THREE.MeshStandardMaterial({ color: '#2f6fd1', roughness: 0.6 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1d6').multiplyScalar(2.5), toneMapped: false }),
    shade: new THREE.MeshStandardMaterial({ color: '#141218', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e8f').multiplyScalar(3), toneMapped: false }),
    guide: new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }),
  }), []);
  const guide = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return new THREE.Line(g, mats.guide);
  }, [mats]);
  useEffect(() => () => {
    disposeAll(textures);
    disposeAll(ballMats);
    disposeAll(Object.values(mats));
    guide.geometry.dispose();
  }, [textures, ballMats, mats, guide]);

  const balls = useRef<Array<THREE.Mesh | null>>([]);
  const cue = useRef<THREE.Group>(null);
  const spin = useMemo(() => new Float64Array(16), []);
  const prev = useMemo(() => new Float64Array(32), []);
  // n: the last shot seen (null until the first look, so arriving mid game does not replay old shots).
  const replay = useRef<{ n: number | null; result: ShotResult | null; t: number }>({ n: null, result: null, t: 0 });

  const game = table.game?.kind === 'pool' ? table.game : null;
  const state = game?.s ?? null;

  // A new shot: work it out (same on every screen) and replay it.
  useEffect(() => {
    const r = replay.current;
    if (r.n === null) {
      r.n = game?.shot?.n ?? 0;
      return;
    }
    if (!game?.shot || game.shot.n === r.n) return;
    r.n = game.shot.n;
    r.result = simulateShot(game.shot.before, game.shot.params);
    r.t = 0;
    onRolling(true);
  }, [game, onRolling]);

  useFrame((s, dt) => {
    const r = replay.current;
    let frame: ArrayLike<number> | null = null;
    if (r.result) {
      r.t += dt;
      const idx = Math.floor(r.t * 60);
      if (idx >= r.result.frames.length - 1) {
        r.result = null;
        onRolling(false);
      } else {
        frame = r.result.frames[idx];
      }
    }
    const current = frame ?? state?.balls ?? null;
    if (current) setBallPositions(balls.current, current, spin, prev);
    const rolling = !!r.result;
    const cueOn = !!state && !rolling && myTurn && !state.balls[2] && state.winner === null && !state.over;
    const a = aim.current;
    const cx = state ? state.balls[0] : 0;
    const cz = state ? state.balls[1] : 0;
    placeCue(cue.current, cueOn, cx, cz, a, s.clock.elapsedTime);
    placeGuide(guide, cueOn, cx, cz, a, state?.balls ?? []);
  });

  const { x, z } = POOL_TABLE_POS;
  const railW = 0.12;
  const outerW = TABLE.width + railW * 2;
  const outerL = TABLE.length + railW * 2;
  return (
    <group>
      <group position={[x, 0, z]}>
        <Still>
        {/* body and legs */}
        <RoundedBox args={[outerW, 0.2, outerL]} radius={0.03} smoothness={2} position={[0, CLOTH_Y - 0.12, 0]} material={mats.rail} />
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => (
          <mesh key={`${sx}${sz}`} position={[sx * (outerW / 2 - 0.12), (CLOTH_Y - 0.22) / 2, sz * (outerL / 2 - 0.15)]} material={mats.leg}>
            <boxGeometry args={[0.12, CLOTH_Y - 0.22, 0.12]} />
          </mesh>
        ))}
        {/* thin neon lines under the body's edges */}
        {[-1, 1].map((s) => (
          <group key={`g${s}`}>
            <mesh position={[s * (outerW / 2 - 0.02), CLOTH_Y - 0.225, 0]} material={mats.glow}>
              <boxGeometry args={[0.015, 0.015, outerL - 0.05]} />
            </mesh>
            <mesh position={[0, CLOTH_Y - 0.225, s * (outerL / 2 - 0.02)]} material={mats.glow}>
              <boxGeometry args={[outerW - 0.05, 0.015, 0.015]} />
            </mesh>
          </group>
        ))}
        {/* cloth */}
        <mesh position={[0, CLOTH_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.cloth}>
          <planeGeometry args={[TABLE.width, TABLE.length]} />
        </mesh>
        {/* rails and cushions */}
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * (TABLE.width / 2 + railW / 2), CLOTH_Y + 0.02, 0]} material={mats.rail}>
              <boxGeometry args={[railW, 0.05, outerL]} />
            </mesh>
            <mesh position={[0, CLOTH_Y + 0.02, s * (TABLE.length / 2 + railW / 2)]} material={mats.rail}>
              <boxGeometry args={[outerW, 0.05, railW]} />
            </mesh>
            <mesh position={[s * (TABLE.width / 2 - 0.012), CLOTH_Y + 0.02, 0]} material={mats.cushion}>
              <boxGeometry args={[0.025, 0.04, TABLE.length - 0.14]} />
            </mesh>
            <mesh position={[0, CLOTH_Y + 0.02, s * (TABLE.length / 2 - 0.012)]} material={mats.cushion}>
              <boxGeometry args={[TABLE.width - 0.14, 0.04, 0.025]} />
            </mesh>
          </group>
        ))}
        {POCKETS.map((p, i) => (
          <mesh key={i} position={[p.x, CLOTH_Y + 0.047, p.z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.pocket}>
            <circleGeometry args={[p.r * 0.95, 20]} />
          </mesh>
        ))}
        </Still>
        {/* balls (positions are table relative) */}
        <group>
          {ballMats.map((m, i) => (
            <mesh key={i} ref={(el) => { balls.current[i] = el; }} material={m} visible={false}>
              <sphereGeometry args={[BALL_R, 24, 16]} />
            </mesh>
          ))}
        </group>
        <primitive object={guide} />
        {/* the cue: a tapered stick, tip at the group's origin, pointing along +z */}
        <group ref={cue} visible={false}>
          <mesh position={[0, 0.0, -0.73]} rotation={[Math.PI / 2, 0, 0]} material={mats.cue}>
            <cylinderGeometry args={[0.0065, 0.014, 1.45, 10]} />
          </mesh>
          <mesh position={[0, 0, -0.004]} rotation={[Math.PI / 2, 0, 0]} material={mats.cueTip}>
            <cylinderGeometry args={[0.0065, 0.0065, 0.008, 10]} />
          </mesh>
        </group>
        {/* lamps */}
        <Still>
        {[-0.7, 0, 0.7].map((lz) => (
          <group key={lz} position={[0, 1.95, lz]}>
            <mesh position={[0, 0.9, 0]} material={mats.leg}>
              <cylinderGeometry args={[0.005, 0.005, 1.8, 6]} />
            </mesh>
            <mesh material={mats.shade}>
              <coneGeometry args={[0.2, 0.18, 24, 1, true]} />
            </mesh>
            <mesh position={[0, -0.06, 0]} material={mats.lamp}>
              <sphereGeometry args={[0.05, 12, 8]} />
            </mesh>
          </group>
        ))}
        </Still>
      </group>
      <pointLight position={[x, 1.7, z]} intensity={8} distance={4} decay={2} color="#fff1d6" />
    </group>
  );
}
