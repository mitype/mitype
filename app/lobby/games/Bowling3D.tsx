'use client';
// Two bowling lanes along the left wall of the games wing. Bowlers stand by
// the door end and roll toward the club. Each lane has its own scoreboard
// screen above the pins. Throws replay from the shared start on every screen
// (see bowlingPhysics.ts).

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Still } from '../Still';
import { BALL, LANE, PIN, PIN_SPOTS, simulateBowl, type BowlResult } from './bowlingPhysics';
import { LANE_FOUL_Z, LANE_TOTAL_WIDTH, type Station } from './stations';
import { frameTotals, framesOf, type BowlingState } from './bowlingRules';
import type { TableState } from './gameStore';
import { canvas, disposeAll, signTexture, toTexture } from '../atriumTextures';
import { markTextureDirty } from './aims';

/** Lane (local) to world: x across, z = foul line + local z (pins are at negative z). */
const worldZ = (localZ: number) => LANE_FOUL_Z + localZ;

function laneTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 2048);
  if (ctx) {
    ctx.fillStyle = '#d8b47e';
    ctx.fillRect(0, 0, 256, 2048);
    // boards
    for (let i = 0; i < 39; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(120,70,30,0.10)' : 'rgba(255,240,210,0.08)';
      ctx.fillRect((i * 256) / 39, 0, 256 / 39, 2048);
    }
    // aiming arrows about a third of the way down (the canvas top is the pin end)
    ctx.fillStyle = '#5a2c18';
    for (let k = -3; k <= 3; k++) {
      const x = 128 + k * 26;
      const y = 1460 + Math.abs(k) * 22;
      ctx.beginPath();
      ctx.moveTo(x, y - 26);
      ctx.lineTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.fill();
    }
    // foul line at the bottom
    ctx.fillStyle = '#1c1c22';
    ctx.fillRect(0, 2040, 256, 8);
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Warm white of the pin lights. */
const PIN_LIGHT = new THREE.Color('#fff1dc');

function pinGeometry(): THREE.LatheGeometry {
  const pts: Array<[number, number]> = [
    [0, 0], [0.026, 0], [0.04, 0.04], [0.06, 0.11], [0.058, 0.15], [0.04, 0.21], [0.022, 0.26],
    [0.021, 0.29], [0.03, 0.33], [0.028, 0.36], [0.016, 0.378], [0, 0.38],
  ];
  const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  geo.computeVertexNormals();
  // Light from the pin light: a hood in front of and above the pins (towards
  // the bowler, +z). Baked into the pin as vertex colours, so every pin shows
  // its round shape (bright front, darker sides and back, darker near the
  // floor) on every device, with or without real lights in the scene.
  const n = geo.attributes.normal;
  const pos = geo.attributes.position;
  const light = new THREE.Vector3(0, 0.55, 0.85).normalize();
  const colors = new Float32Array(n.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.set(n.getX(i), n.getY(i), n.getZ(i));
    const facing = Math.max(0, v.dot(light));
    const height = pos.getY(i) / 0.38;
    const shade = (0.3 + 0.7 * facing) * (0.72 + 0.28 * Math.min(1, height * 1.6));
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * 0.97;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * The pins' material: white with a clear coat, and a glow (so they read
 * bright on phones without real lights) that follows the baked shading
 * instead of washing the pins out flat.
 */
function pinMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#f7f5f0', roughness: 0.22, clearcoat: 1, vertexColors: true,
    emissive: PIN_LIGHT, emissiveIntensity: 0.55,
  });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb * vColor.rgb;\n#endif',
    );
  };
  return m;
}

/** Paints a lane's scoreboard: names, frame by frame marks and totals. */
function drawScoreboard(ctx: CanvasRenderingContext2D, w: number, h: number, title: string, names: string[], s: BowlingState | null) {
  ctx.fillStyle = '#0b0912';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ff2e8f';
  ctx.fillRect(0, 0, w, 6);
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 20, 18);
  if (!s) {
    ctx.font = '28px Arial, sans-serif';
    ctx.fillStyle = '#b9c2ff';
    ctx.fillText('Walk up to the lane to bowl', 20, 80);
    return;
  }
  ctx.font = '26px Arial, sans-serif';
  if (s.message) {
    ctx.fillStyle = '#38d6ff';
    ctx.textAlign = 'right';
    ctx.fillText(s.message, w - 20, 22);
    ctx.textAlign = 'left';
  }
  const rowH = 56;
  const left = 170;
  const frameW = (w - left - 120) / 10;
  s.rolls.forEach((rolls, p) => {
    const y = 70 + p * rowH;
    ctx.fillStyle = p === s.turn && !s.finished ? 'rgba(255,46,143,0.25)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(10, y, w - 20, rowH - 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText((names[p] || `Player ${p + 1}`).slice(0, 10), 20, y + 12);
    const frames = framesOf(rolls);
    const totals = frameTotals(rolls);
    ctx.font = '20px Arial, sans-serif';
    for (let f = 0; f < 10; f++) {
      const fx = left + f * frameW;
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.strokeRect(fx, y, frameW, rowH - 6);
      const balls = frames[f] ?? [];
      const marks = balls.map((b, i) => {
        if (b === 10 && (f < 9 || i === 0 || balls[i - 1] === 10 || (i === 2 && balls[0] + balls[1] === 10))) return 'X';
        if (i > 0 && balls[i - 1] !== 10 && balls[i - 1] + b === 10 && !(f === 9 && i === 2 && balls[0] + balls[1] !== 10 && balls[0] !== 10)) return '/';
        return b === 0 ? '-' : String(b);
      });
      ctx.fillStyle = '#b9c2ff';
      ctx.fillText(marks.join(' '), fx + 6, y + 4);
      const t = totals[f];
      if (t !== null && t !== undefined) {
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(t), fx + 6, y + 26);
      }
    }
    const total = totals.filter((v): v is number => v !== null);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(total.length ? total[total.length - 1] : 0), w - 100, y + 12);
  });
}

export interface BowlAim { x: number; curve: number }

interface LaneProps {
  station: Station;
  table: TableState | undefined;
  names: string[];
  aim: MutableRefObject<BowlAim> | null;
  canBowl: boolean;
  onRolling: (lane: string, rolling: boolean) => void;
  quality: 'high' | 'low';
}

/** Ten pins drawn as one shape, and their red stripes as another. */
class PinSet {
  readonly group = new THREE.Group();
  readonly pins: THREE.Object3D[] = PIN_SPOTS.map(() => new THREE.Object3D());
  private readonly parts: THREE.InstancedMesh[];
  private seen = '';
  constructor(body: THREE.BufferGeometry, bodyMat: THREE.Material, stripeMat: THREE.Material) {
    const ring = (r: number, y: number) => new THREE.TorusGeometry(r, 0.003, 6, 18).rotateX(Math.PI / 2).translate(0, y, 0);
    const [a, b] = [ring(0.0225, PIN.height * 0.7), ring(0.0215, PIN.height * 0.66)];
    this.stripes = mergeGeometries([a, b]);
    a.dispose(); b.dispose();
    this.parts = [new THREE.InstancedMesh(body, bodyMat, 10), new THREE.InstancedMesh(this.stripes, stripeMat, 10)];
    for (const m of this.parts) { m.frustumCulled = false; this.group.add(m); }
  }
  private readonly stripes: THREE.BufferGeometry;
  /** After setPins: moves them only when something moved. */
  place(rolling: boolean, standing: boolean[]) {
    const now = rolling ? 'rolling' : standing.map(Number).join('');
    if (now === this.seen && !rolling) return;
    this.seen = now;
    this.pins.forEach((p, i) => {
      p.updateMatrix();
      if (!p.visible) p.matrix.makeScale(0, 0, 0);
      for (const m of this.parts) m.setMatrixAt(i, p.matrix);
    });
    for (const m of this.parts) m.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.stripes.dispose(); for (const m of this.parts) m.dispose(); }
}

function setPins(pins: Array<THREE.Object3D | null>, frame: ArrayLike<number> | null, standing: boolean[], x0: number) {
  for (let i = 0; i < 10; i++) {
    const p = pins[i];
    if (!p) continue;
    if (frame) {
      const px = frame[2 + i * 3];
      const pz = frame[3 + i * 3];
      const tilt = frame[4 + i * 3];
      const off = Math.abs(px) > LANE.width / 2 + 0.05 || pz < -LANE.length - 0.25;
      p.visible = !off && (standing[i] || tilt < 1);
      p.position.set(x0 + px, 0.005, worldZ(pz));
      p.rotation.set(tilt * (Math.PI / 2) * 0.95, (i * 1.3) % 6.28, 0);
    } else {
      p.visible = standing[i];
      p.position.set(x0 + PIN_SPOTS[i].x, 0.005, worldZ(PIN_SPOTS[i].z));
      p.rotation.set(0, 0, 0);
    }
  }
}

function setBall(ball: THREE.Mesh | null, frame: ArrayLike<number> | null, x0: number, aimX: number | null) {
  if (!ball) return;
  if (frame) {
    ball.visible = frame[1] > -LANE.length - 0.4;
    ball.position.set(x0 + frame[0], BALL.r, worldZ(frame[1]));
    ball.rotation.x -= 0.25;
  } else if (aimX !== null) {
    ball.visible = true;
    ball.position.set(x0 + aimX, BALL.r, worldZ(0.35));
  } else {
    ball.visible = false;
  }
}

function Lane({ station, table, names, aim, canBowl, onRolling, quality }: LaneProps) {
  const x0 = station.x;
  const tex = useMemo(() => laneTexture(), []);
  const pinGeo = useMemo(() => pinGeometry(), []);
  const sign = useMemo(() => signTexture('BOWL', '#ff2e8f'), []);
  const board = useMemo(() => {
    const [c, ctx] = canvas(1024, 320);
    const t = toTexture(c, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return { c, ctx, t };
  }, []);
  const mats = useMemo(() => ({
    lane: new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
    gutter: new THREE.MeshStandardMaterial({ color: '#1c1a22', metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }),
    pin: pinMaterial(),
    stripe: new THREE.MeshStandardMaterial({ color: '#c8283f' }),
    ball: new THREE.MeshPhysicalMaterial({ color: station.id === 'lane-1' ? '#6b2fd1' : '#d12f7a', roughness: 0.1, clearcoat: 1, metalness: 0.2 }),
    masking: new THREE.MeshStandardMaterial({ color: '#100c16', roughness: 0.6 }),
    // dark polished wood under the pins, so the white pins stand out against it
    deck: new THREE.MeshPhysicalMaterial({ color: '#4a3020', roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    pinLight: new THREE.MeshBasicMaterial({ color: PIN_LIGHT.clone().multiplyScalar(3.2), toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color('#38d6ff').multiplyScalar(2.6), toneMapped: false }),
    screen: new THREE.MeshBasicMaterial({ map: board.t, toneMapped: false }),
  }), [tex, board, station.id]);
  useEffect(() => () => {
    tex.dispose(); pinGeo.dispose(); sign.texture.dispose(); board.t.dispose(); disposeAll(Object.values(mats));
  }, [tex, pinGeo, sign, board, mats]);

  const game = table?.game?.kind === 'bowling' ? table.game : null;
  const state = game?.s ?? null;

  // Repaint the scoreboard whenever the game changes.
  useEffect(() => {
    if (!board.ctx) return;
    drawScoreboard(board.ctx, 1024, 320, station.label, names, state);
    markTextureDirty(board.t);
  }, [board, station.label, names, state]);

  const pinSet = useMemo(() => new PinSet(pinGeo, mats.pin, mats.stripe), [pinGeo, mats]);
  useEffect(() => () => pinSet.dispose(), [pinSet]);
  const ball = useRef<THREE.Mesh>(null);
  const replay = useRef<{ n: number | null; result: BowlResult | null; standing: boolean[]; t: number }>({ n: null, result: null, standing: [], t: 0 });

  useEffect(() => {
    const r = replay.current;
    if (r.n === null) {
      r.n = game?.ball?.n ?? 0;
      return;
    }
    if (!game?.ball || game.ball.n === r.n) return;
    r.n = game.ball.n;
    r.result = simulateBowl(game.ball.standing, game.ball.params);
    r.standing = game.ball.standing;
    r.t = 0;
    onRolling(station.id, true);
  }, [game, onRolling, station.id]);

  useFrame((_, dt) => {
    const r = replay.current;
    let frame: Float64Array | null = null;
    if (r.result) {
      r.t += dt;
      const idx = Math.floor(r.t * 60);
      // Hold on the final frame for a moment so everyone sees the result.
      if (idx >= r.result.frames.length + 50) {
        r.result = null;
        onRolling(station.id, false);
      } else {
        frame = r.result.frames[Math.min(idx, r.result.frames.length - 1)];
      }
    }
    const standing = frame ? r.standing : (state?.standing ?? new Array(10).fill(true));
    setPins(pinSet.pins, frame, standing, x0);
    pinSet.place(!!frame, standing);
    setBall(ball.current, frame, x0, !frame && canBowl && aim ? aim.current.x : null);
  });

  const laneLen = LANE.length;
  return (
    <group>
      <Still>
      {/* lane bed */}
      <mesh position={[x0, 0.003, worldZ(-laneLen / 2)]} rotation={[-Math.PI / 2, 0, 0]} material={mats.lane}>
        <planeGeometry args={[LANE.width, laneLen]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* gutters: half pipes */}
          <mesh position={[x0 + s * (LANE.width / 2 + LANE.gutter / 2), 0.06, worldZ(-laneLen / 2)]} rotation={[Math.PI / 2, 0, 0]} material={mats.gutter}>
            <cylinderGeometry args={[LANE.gutter / 2, LANE.gutter / 2, laneLen, 16, 1, true, Math.PI / 2, Math.PI]} />
          </mesh>
          <mesh position={[x0 + s * (LANE_TOTAL_WIDTH / 2), 0.015, worldZ(-laneLen / 2)]} material={mats.glow}>
            <boxGeometry args={[0.02, 0.02, laneLen]} />
          </mesh>
        </group>
      ))}
      {/* pin deck */}
      <mesh position={[x0, 0.004, worldZ(-laneLen + 0.5)]} rotation={[-Math.PI / 2, 0, 0]} material={mats.deck}>
        <planeGeometry args={[LANE.width, 1.2]} />
      </mesh>
      {/* the pin light: a dark hood hanging just in front of the pins, with a
          bright strip on its underside shining down on them, like a real alley */}
      <mesh position={[x0, 1.0, worldZ(-laneLen + 1.18)]} material={mats.masking}>
        <boxGeometry args={[LANE_TOTAL_WIDTH, 0.3, 0.08]} />
      </mesh>
      <mesh position={[x0, 0.855, worldZ(-laneLen + 1.12)]} material={mats.pinLight}>
        <boxGeometry args={[LANE_TOTAL_WIDTH - 0.12, 0.02, 0.05]} />
      </mesh>
      {quality === 'high' && (
        <pointLight position={[x0, 0.82, worldZ(-laneLen + 0.75)]} intensity={2.6} distance={2.6} decay={2} color={PIN_LIGHT} />
      )}
      {/* masking unit above the pins, with the scoreboard */}
      <mesh position={[x0, 1.9, worldZ(-laneLen - 0.35)]} material={mats.masking}>
        <boxGeometry args={[LANE_TOTAL_WIDTH, 2.6, 0.5]} />
      </mesh>
      <mesh position={[x0, 0.4, worldZ(-laneLen - 0.62)]} material={mats.masking}>
        <boxGeometry args={[LANE_TOTAL_WIDTH, 0.8, 0.05]} />
      </mesh>
      <mesh position={[x0, 2.35, worldZ(-laneLen - 0.09)]} material={mats.screen}>
        <planeGeometry args={[LANE_TOTAL_WIDTH - 0.1, (LANE_TOTAL_WIDTH - 0.1) * (320 / 1024)]} />
      </mesh>
      <mesh position={[x0, 3.0, worldZ(-laneLen - 0.09)]}>
        <planeGeometry args={[sign.aspect * 0.32, 0.32]} />
        <meshBasicMaterial map={sign.texture} transparent toneMapped={false} depthWrite={false} />
      </mesh>
      </Still>
      {/* pins */}
      <primitive object={pinSet.group} />
      <mesh ref={ball} material={mats.ball} visible={false}>
        <sphereGeometry args={[BALL.r, 28, 20]} />
      </mesh>
    </group>
  );
}

interface Props {
  stations: Station[];
  tables: Record<string, TableState>;
  namesFor: (t: TableState | undefined) => string[];
  myStation: string | null;
  myTurn: boolean;
  aim: MutableRefObject<BowlAim>;
  onRolling: (lane: string, rolling: boolean) => void;
  quality: 'high' | 'low';
}

export function Bowling3D({ stations, tables, namesFor, myStation, myTurn, aim, onRolling, quality }: Props) {
  return (
    <>
      {stations.map((st) => (
        <Lane
          key={st.id}
          station={st}
          table={tables[st.id]}
          names={namesFor(tables[st.id])}
          aim={st.id === myStation ? aim : null}
          canBowl={st.id === myStation && myTurn}
          onRolling={onRolling}
          quality={quality}
        />
      ))}
    </>
  );
}
