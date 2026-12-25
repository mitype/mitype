'use client';
// The three terrace games in the garden: the cans, bags and shoes, the ring you
// aim with, and the camera while you play. Loaded with the garden.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { LightField } from '../gardenBake';
import { blobShadow } from '../Character';
import { gardenSound } from '../gardenAudio';
import { isOutside } from '../lobbyMath';
import type { SelfState } from '../Club';
import { useTables, type GameSession, type GameView } from './Games';
import { gameOver, turnSeat, type GameStore } from './gameStore';
import { STATIONS, YARD_VIEWS, YARD_WATCH, type Station, type View } from './stations';
import { setGameView } from './aims';
import { aimLimits, flight, isYard, letGo, type Heard, type YardKind } from './yardPhysics';
import { aimedAt, clearTap, putAim, type YardAimRef } from './yardAim';
import { Court, spotOf, type Outside } from './yardStage';

const DOTS = 15;
const GOLD = new THREE.Color('#ffc95a').multiplyScalar(1.9);

/** The ring and the dotted arc to it: one shape, moved to where you aim. */
class Guide {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly ring: Float32Array;
  constructor(material: THREE.Material) {
    const parts: number[] = []; const ix: number[] = [];
    const SEG = 48;
    // two thin circles
    for (const [a, b] of [[0.78, 1], [0.28, 0.42]]) for (let i = 0; i < SEG; i++) {
      const t0 = (i / SEG) * Math.PI * 2; const t1 = ((i + 1) / SEG) * Math.PI * 2; const n = parts.length / 3;
      for (const [r, t] of [[a, t0], [b, t0], [b, t1], [a, t1]]) parts.push(Math.cos(t) * r, 0, Math.sin(t) * r);
      ix.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    this.ring = new Float32Array(parts);
    const all = new Float32Array(parts.length + DOTS * 12);
    for (let i = 0; i < DOTS; i++) { const n = parts.length / 3 + i * 4; ix.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    this.pos = new THREE.BufferAttribute(all, 3).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    // (every flat shape here has these, so it is prepared together with them)
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(all.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.userData.noBake = true;
  }
  hide() { this.mesh.position.y = -80; }
  show(kind: YardKind, seat: number, x: number, z: number, time: number, camera: THREE.Camera) {
    this.mesh.position.y = 0;
    const y = kind === 'cornhole' ? tiltAt(z) : aimLimits(kind, seat).y;
    const size = (kind === 'pong' ? 0.33 : kind === 'cornhole' ? 0.17 : 0.24) * (1 + 0.05 * Math.sin(time * 4));
    const slope = kind === 'cornhole' && tiltAt(z) > 0.03 ? 0.167 : 0;
    const p = this.pos; const r = this.ring;
    for (let i = 0; i < r.length / 3; i++) p.setXYZ(i, x + r[i * 3] * size, y + 0.012 - r[i * 3 + 2] * size * slope, z + r[i * 3 + 2] * size);
    const from = letGo(kind, seat);
    const f = flight(kind, from, x, y, z);
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    for (let i = 0; i < DOTS; i++) {
      // beads that run along the arc
      const t = f.time * (0.12 + 0.86 * ((i + ((time * 0.55) % 1)) / DOTS));
      dot.set(from[0] + f.vx * t, from[1] + f.vy * t - 4.905 * t * t, from[2] + f.vz * t);
      // the same size on the screen near and far, smaller where the arc begins
      const s = camera.position.distanceTo(dot) * 0.0042 * Math.min(1, 0.35 + (t / f.time) * 1.2);
      const n = r.length / 3 + i * 4;
      [[-1, 0], [0, -1], [1, 0], [0, 1]].forEach(([a, b], k) => p.setXYZ(n + k, dot.x + (right.x * a + up.x * b) * s, dot.y + (right.y * a + up.y * b) * s, dot.z + (right.z * a + up.z * b) * s));
    }
    p.needsUpdate = true;
  }
}
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const dot = new THREE.Vector3();
/** The top of the far board, or the ground in front of and behind it. */
function tiltAt(z: number): number { const k = (-19.3 - z) / 0.986; return Math.abs(k) < 0.6 ? 0.21 + k * 0.164 + 0.01 : 0.02; }

/** Close to where it comes down. */
const LANDING: Record<YardKind, View> = {
  pong: { px: 17.5, py: 2.45, pz: -11.2, tx: 16.35, ty: 0.6, tz: -15.1, fov: 50 },
  cornhole: { px: 26.2, py: 1.62, pz: -16.9, tx: 25.27, ty: 0.24, tz: -19.35, fov: 42 },
  horseshoes: { px: 37.6, py: 1.4, pz: -17.1, tx: 36.45, ty: 0.12, tz: -19.25, fov: 40 },
};

const NEAR_CANS: View = { px: 15.3, py: 2.45, pz: -12.9, tx: 16.45, ty: 0.6, tz: -9.0, fov: 50 };

interface Props {
  field: LightField;
  low: boolean;
  store: GameStore;
  session: GameSession | null;
  gameView: MutableRefObject<GameView>;
  aim: YardAimRef;
  selfRef: MutableRefObject<SelfState>;
  onRolling: (id: string, rolling: boolean) => void;
}

const YARDS = STATIONS.filter((s): s is Station & { kind: YardKind } => isYard(s.kind));
const ray = new THREE.Raycaster();
const at = new THREE.Vector2();
const plane = new THREE.Plane();
const hit = new THREE.Vector3();

export function Yard3D({ field, low, store, session, gameView, aim, selfRef, onRolling }: Props) {
  const tables = useTables(store);
  const kit = useMemo(() => {
    const surface = new THREE.MeshBasicMaterial({ vertexColors: true });
    const shade = new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, toneMapped: false });
    const gold = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false });
    return { surface, shade, gold, courts: YARDS.map((s) => new Court(s.kind, field, surface, shade, low)), guide: new Guide(gold) };
  }, [field, low]);
  useEffect(() => () => {
    for (const c of kit.courts) c.dispose();
    kit.guide.mesh.geometry.dispose();
    for (const m of [kit.surface, kit.shade, kit.gold]) m.dispose();
  }, [kit]);
  const was = useRef<Record<string, boolean>>({});

  useFrame(({ camera, clock }, raw) => {
    const dt = Math.min(raw, 0.1);
    let guided = false;
    const outside = isOutside(selfRef.current.x);
    YARDS.forEach((s, i) => {
      const court = kit.courts[i];
      const table = tables[s.id];
      const mine = session?.stationId === s.id ? table.players.indexOf(store.me) : -1;
      const playing = session?.stationId === s.id && session.mode === 'play' && mine >= 0;
      const seat = table.game && !gameOver(table) ? turnSeat(table) : -1;
      const myTurn = playing && seat === mine;
      const a = aim.current;
      const spot = myTurn && a.kind === s.kind && a.seat === mine && a.turn !== '' ? aimedAt(a) : null;
      const o: Outside = {
        dt, camera: camera.position,
        here: (id) => store.isHere(id, table),
        heard: (h: Heard, x, y, z) => {
          if (!outside) return;
          const d = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
          gardenSound.current?.hit(h.kind, h.v / (1 + d * 0.16), x, z);
        },
        aim: spot ? { x: spot.x, y: aimLimits(s.kind, mine).y, z: spot.z } : null,
      };
      court.setPlayers(table.players);
      court.update(table, o);
      court.spare(!!table.game && table.game.kind === s.kind && 'players' in table.game.s && table.game.s.players === 1);
      if (was.current[s.id] !== court.rolling) { was.current[s.id] = court.rolling; onRolling(s.id, court.rolling); }
      if (spot && !court.rolling) {
        if (a.tap) {
          ray.setFromCamera(at.set(a.tap.x, a.tap.y), camera);
          plane.setComponents(0, 1, 0, -aimLimits(s.kind, mine).y);
          if (ray.ray.intersectPlane(plane, hit)) putAim(aim, hit.x, hit.z);
          clearTap(aim);
        }
        const p = aimedAt(aim.current);
        kit.guide.show(s.kind, mine, p.x, p.z, clock.elapsedTime, camera);
        guided = true;
      }
      if (playing) {
        // over your shoulder; once it is on its way, closer to where it lands
        const f = court.flying;
        // (in pong only your own throws: theirs come toward you)
        const landing = f.t > 0.42 && (s.kind !== 'pong' || f.seat === mine);
        const b = spotOf(s.kind, mine);
        // side by side, the picture is over the shoulder of whoever is throwing, so you see your friend's throw as well as your own
        const whose = s.kind === 'pong' ? mine : f.t >= 0 || court.rolling ? f.seat : seat >= 0 ? seat : mine;
        setGameView(gameView, landing ? (s.kind === 'pong' && mine === 1 ? NEAR_CANS : LANDING[s.kind]) : YARD_VIEWS[s.kind][whose], { x: b.x, z: b.z, r: b.r, seat: null }, true);
      }
      else if (session?.stationId === s.id && session.mode === 'watch') {
        const f = court.flying;
        setGameView(gameView, f.t > 0.55 ? (s.kind === 'pong' && f.seat === 1 ? NEAR_CANS : LANDING[s.kind]) : YARD_WATCH[s.kind], null, false);
      }
    });
    if (!guided) kit.guide.hide();
  });

  return (
    <group>
      {kit.courts.map((c) => (
        <group key={c.kind}>
          <primitive object={c.props.mesh} />
          <primitive object={c.shadows.mesh} />
        </group>
      ))}
      <primitive object={kit.guide.mesh} />
    </group>
  );
}
