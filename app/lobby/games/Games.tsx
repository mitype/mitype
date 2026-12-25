'use client';
// The games wing: furniture, every game table, the cameras while playing,
// and the link between the 3D tables and the shared game state.

import { useCallback, useEffect, useMemo, useSyncExternalStore, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { ROOM } from '../lobbyMath';
import { Still } from '../Still';
import { disposeAll, signTexture } from '../atriumTextures';
import {
  BOOTHS, LANE_FOUL_Z, LANE_TOTAL_WIDTH, LANE_XS, POOL_TABLE_POS, SECTIONAL_DEPTH, SECTIONAL_SEAT, STATIONS,
  type Station, type View,
} from './stations';
import { GameStore, HOUSE, gameOver, skipTurn, turnSeat, type TableState, type Tables } from './gameStore';
import { BoardGame3D } from './BoardGame3D';
import { Pool3D, type PoolAim } from './Pool3D';
import { Darts3D, type DartAim } from './Darts3D';
import { Bowling3D, type BowlAim } from './Bowling3D';
import { playChess, practiceChessMove } from './chessRules';
import { playCheckers, practiceCheckersMove } from './checkersRules';
import { LANE } from './bowlingPhysics';
import { setGameCamera } from './aims';
import { TABLE } from './poolGame';
import type { YardAimRef } from './yardAim';

// --- the shared store ---------------------------------------------------------

interface Channel {
  status: string;
  peers: string[];
  sendGame: (m: Record<string, unknown>) => void;
  onGame: (fn: (m: Record<string, unknown>, from: string) => void) => () => void;
}

/** One store for the lobby, connected to the Realtime channel. */
export function useGameStore(userId: string, channel: Channel): GameStore {
  const store = useMemo(() => new GameStore(userId), [userId]);
  const { status, peers, sendGame, onGame } = channel;
  useEffect(() => { store.setSender(sendGame); }, [store, sendGame]);
  useEffect(() => onGame(store.receive), [store, onGame]);
  useEffect(() => { store.setPresent(peers); }, [store, peers]);
  // On connecting, and when someone new arrives, share what we know.
  useEffect(() => { if (status === 'live') store.hello(); }, [store, status]);
  return store;
}

export function useTables(store: GameStore): Tables {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** What you are doing at a game, if anything. */
export interface GameSession { stationId: string; mode: 'play' | 'watch' }

/** Shared with LocalPlayer: where the camera goes and where your body is while at a game. */
export interface GameView {
  view: View | null;
  body: { x: number; z: number; r: number; seat: number | null } | null;
  /** You see your own body while playing (the terrace games: you watch yourself throw). */
  self?: boolean;
}

/** Aims, shared between the on screen controls and the 3D scene. */
export interface Aims {
  pool: MutableRefObject<PoolAim>;
  darts: MutableRefObject<DartAim>;
  bowl: MutableRefObject<BowlAim>;
  yard: YardAimRef;
}

// --- furniture and colliders -----------------------------------------------------

/** Hidden collision shapes for the wing's furniture (placed inside the club's collider). */
export function GameColliders() {
  const box = (key: string, x: number, z: number, w: number, d: number, h: number) => (
    <mesh key={key} position={[x, h / 2, z]}>
      <boxGeometry args={[w, h, d]} />
    </mesh>
  );
  const laneStart = LANE_FOUL_Z - LANE.length - 0.8;
  const laneLen = LANE_FOUL_Z - laneStart;
  const lanesX0 = LANE_XS[0] - LANE_TOTAL_WIDTH / 2 - 0.4;
  const lanesX1 = LANE_XS[LANE_XS.length - 1] + LANE_TOTAL_WIDTH / 2;
  return (
    <>
      {/* the lanes themselves (keep people on the approach) */}
      {box('lanes', (lanesX0 + lanesX1) / 2, laneStart + laneLen / 2, lanesX1 - lanesX0, laneLen, 1.1)}
      {box('pool', POOL_TABLE_POS.x, POOL_TABLE_POS.z, TABLE.width + 0.3, TABLE.length + 0.3, 0.9)}
      {STATIONS.filter((s) => s.kind === 'chess' || s.kind === 'checkers').map((s) => box(s.id, s.x, s.z, 0.85, 0.85, 0.8))}
      {BOOTHS.flatMap((b, i) => [
        box(`bt${i}`, b.table.x, b.table.z, 0.9, 0.5, 0.45),
        ...b.runs.map((r, k) => {
          const along = Math.abs(Math.sin(r.r)) > 0.5;
          return box(`br${i}${k}`, r.x, r.z, along ? SECTIONAL_DEPTH : r.length, along ? r.length : SECTIONAL_DEPTH, 0.85);
        }),
      ])}
    </>
  );
}

function Wing({ quality }: { quality: 'high' | 'low' }) {
  const signs = useMemo(() => ({ games: signTexture('GAME ROOM', '#38d6ff') }), []);
  const mats = useMemo(() => ({
    sofa: new THREE.MeshPhysicalMaterial({ color: '#2b2840', roughness: 0.75, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff7ab8') }),
    table: new THREE.MeshPhysicalMaterial({ color: '#0b0b10', roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e8f').multiplyScalar(2.4), toneMapped: false }),
    cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color('#38d6ff').multiplyScalar(2.4), toneMapped: false }),
    approach: new THREE.MeshPhysicalMaterial({ color: '#cfa36c', roughness: 0.3, clearcoat: 0.8 }),
  }), []);
  useEffect(() => () => { signs.games.texture.dispose(); disposeAll(Object.values(mats)); }, [signs, mats]);
  return (
    <group>
      {/* "GAME ROOM" hanging where the club becomes the wing */}
      <mesh position={[0, 4.6, 9.2]}>
        <planeGeometry args={[signs.games.aspect * 0.55, 0.55]} />
        <meshBasicMaterial map={signs.games.texture} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {/* sectional booths */}
      {BOOTHS.map((b, i) => (
        <group key={i}>
          {b.runs.map((run, k) => (
            <group key={k} position={[run.x, 0, run.z]} rotation={[0, run.r, 0]}>
              <RoundedBox args={[run.length, 0.42, SECTIONAL_DEPTH]} radius={0.08} smoothness={3} position={[0, SECTIONAL_SEAT - 0.21, 0]} material={mats.sofa} />
              <RoundedBox args={[run.length, 0.5, 0.2]} radius={0.08} smoothness={3} position={[0, SECTIONAL_SEAT + 0.2, -SECTIONAL_DEPTH / 2 + 0.1]} material={mats.sofa} />
              <mesh position={[0, 0.03, SECTIONAL_DEPTH / 2 - 0.03]} material={mats.glow}>
                <boxGeometry args={[run.length - 0.2, 0.02, 0.02]} />
              </mesh>
            </group>
          ))}
          <RoundedBox args={[0.9, 0.4, 0.5]} radius={0.04} smoothness={2} position={[b.table.x, 0.2, b.table.z]} material={mats.table} />
        </group>
      ))}
      {/* bowling approach floor */}
      <mesh position={[(LANE_XS[0] + LANE_XS[1]) / 2, 0.002, (LANE_FOUL_Z + ROOM.walkFront) / 2 + 0.2]} rotation={[-Math.PI / 2, 0, 0]} material={mats.approach}>
        <planeGeometry args={[LANE_TOTAL_WIDTH * 2 + 0.1, ROOM.front - LANE_FOUL_Z]} />
      </mesh>
      <mesh position={[(LANE_XS[0] + LANE_XS[1]) / 2, 0.006, LANE_FOUL_Z]} material={mats.cyan}>
        <boxGeometry args={[LANE_TOTAL_WIDTH * 2 + 0.1, 0.01, 0.03]} />
      </mesh>
      {/* Extra mood lights on computers only; every light costs each surface on a phone. */}
      {quality === 'high' ? (
        <>
          <pointLight position={[-3.7, 2.6, 13.8]} intensity={7} distance={6} decay={2} color="#ffd9b0" />
          <pointLight position={[-9.8, 3.2, 14]} intensity={6} distance={8} decay={2} color="#ff7ab8" />
          <pointLight position={[9.6, 2.8, 14.7]} intensity={6} distance={6} decay={2} color="#9fd8ff" />
          <pointLight position={[0, 3.4, 18.6]} intensity={7} distance={9} decay={2} color="#ffc6a0" />
          {/* a wide soft fill over the middle of the wing so walls, darts and the booths read */}
          <pointLight position={[-1, 3.6, 15.4]} intensity={30} distance={17} decay={2} color="#ffd2b0" />
        </>
      ) : (
        <pointLight position={[-1, 3.4, 15.5]} intensity={30} distance={17} decay={2} color="#ffd2b0" />
      )}
    </group>
  );
}

// --- cameras ---------------------------------------------------------------------

function setView(v: View, px: number, py: number, pz: number, tx: number, ty: number, tz: number) {
  v.px = px; v.py = py; v.pz = pz; v.tx = tx; v.ty = ty; v.tz = tz;
}

/** Keeps the pool camera behind the cue ball, along the aim, on your shot. */
function PoolCamera({ table, gameView, aim, active }: {
  table: TableState | undefined; gameView: MutableRefObject<GameView>; aim: MutableRefObject<PoolAim>; active: boolean;
}) {
  const view = useMemo<View>(() => ({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 }), []);
  useFrame(() => {
    const gv = gameView.current;
    const g = table?.game?.kind === 'pool' ? table.game.s : null;
    if (!active || !g || !gv.view) return;
    const a = aim.current;
    const bx = POOL_TABLE_POS.x + g.balls[0];
    const bz = POOL_TABLE_POS.z + g.balls[1];
    // Up and behind the cue ball, looking just past it, so the ball sits mid screen above the panel.
    setView(view, bx - a.dx * 0.85, POOL_TABLE_POS.height + 0.85, bz - a.dz * 0.85, bx + a.dx * 0.55, POOL_TABLE_POS.height - 0.15, bz + a.dz * 0.55);
    setGameCamera(gameView, view);
  });
  return null;
}

// --- the practice opponent ---------------------------------------------------------

/** When it is the house's turn at a board game I am hosting, it moves after a short pause. */
export function useHouse(store: GameStore, tables: Tables) {
  useEffect(() => {
    const timers: number[] = [];
    for (const t of Object.values(tables)) {
      if (!t.game || (t.kind !== 'chess' && t.kind !== 'checkers') || gameOver(t)) continue;
      const seat = turnSeat(t);
      if (t.players[seat] !== HOUSE) continue;
      // Only the first human at the table runs the house.
      const host = t.players.find((p) => p && p !== HOUSE);
      if (host !== store.me) continue;
      timers.push(window.setTimeout(() => {
        store.change(t.id, (cur) => {
          const g = cur.game;
          if (!g || turnSeat(cur) !== seat) return null;
          if (g.kind === 'chess') {
            const m = practiceChessMove(g.s);
            const next = m && playChess(g.s, m.from, m.to);
            return next ? { ...cur, game: { kind: 'chess', s: next } } : null;
          }
          if (g.kind === 'checkers') {
            const m = practiceCheckersMove(g.s);
            const next = m && playCheckers(g.s, m.from, m.to);
            return next ? { ...cur, game: { kind: 'checkers', s: next } } : null;
          }
          return null;
        });
      }, 900));
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [store, tables]);

  // A player left in the middle of pool, darts or bowling: after a few seconds
  // the first player still here moves the game on, so it never stalls.
  useEffect(() => {
    const timers: number[] = [];
    for (const t of Object.values(tables)) {
      if (!t.game || t.kind === 'chess' || t.kind === 'checkers' || gameOver(t)) continue;
      const seat = turnSeat(t);
      const who = t.players[seat];
      if (!who || store.isHere(who, t)) continue;
      const host = t.players.find((p) => p && store.isHere(p, t));
      if (host !== store.me) continue;
      timers.push(window.setTimeout(() => {
        store.change(t.id, (cur) => {
          if (!cur.game || turnSeat(cur) !== seat || store.isHere(cur.players[seat], cur)) return null;
          const next = skipTurn(cur.game);
          return next ? { ...cur, game: next } : null;
        });
      }, 4000));
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [store, tables]);
}

// --- everything in the 3D scene ------------------------------------------------------

interface SceneProps {
  quality: 'high' | 'low';
  store: GameStore;
  session: GameSession | null;
  gameView: MutableRefObject<GameView>;
  aims: Aims;
  namesFor: (t: TableState | undefined) => string[];
  onRolling: (id: string, rolling: boolean) => void;
}

export function GamesScene({ quality, store, session, gameView, aims, namesFor, onRolling }: SceneProps) {
  const tables = useTables(store);
  const me = store.me;
  const playingAt = session?.mode === 'play' ? session.stationId : null;
  const mySeatAt = (id: string) => (playingAt === id ? tables[id]?.players.indexOf(me) ?? -1 : -1);
  const myTurnAt = (id: string) => {
    const t = tables[id];
    const seat = mySeatAt(id);
    if (!t || seat < 0 || !t.game || gameOver(t) || turnSeat(t) !== seat) return false;
    // Board games wait for both players (or the practice partner).
    if (t.kind === 'chess' || t.kind === 'checkers') return store.seatsOf(t).every(Boolean);
    return true;
  };

  const boardMove = useCallback((id: string) => (from: number, to: number) => {
    store.change(id, (cur) => {
      const g = cur.game;
      if (!g) return null;
      if (g.kind === 'chess') {
        const next = playChess(g.s, from, to);
        return next ? { ...cur, game: { kind: 'chess', s: next } } : null;
      }
      if (g.kind === 'checkers') {
        const next = playCheckers(g.s, from, to);
        return next ? { ...cur, game: { kind: 'checkers', s: next } } : null;
      }
      return null;
    });
  }, [store]);

  const boards = STATIONS.filter((s) => s.kind === 'chess' || s.kind === 'checkers');
  const darts = STATIONS.filter((s) => s.kind === 'darts');
  const lanes = STATIONS.filter((s) => s.kind === 'bowling');
  const pool = STATIONS.find((s) => s.kind === 'pool') as Station;

  return (
    <group>
      <Still><Wing quality={quality} /></Still>
      {boards.map((s) => (
        <BoardGame3D
          key={s.id}
          station={s}
          table={tables[s.id]}
          mySeat={mySeatAt(s.id)}
          myTurn={myTurnAt(s.id)}
          onMove={boardMove(s.id)}
        />
      ))}
      <Pool3D table={tables[pool.id]} myTurn={myTurnAt(pool.id)} aim={aims.pool} onRolling={(r) => onRolling(pool.id, r)} />
      <PoolCamera table={tables[pool.id]} gameView={gameView} aim={aims.pool} active={myTurnAt(pool.id)} />
      <Darts3D
        stations={darts}
        tables={tables}
        myStation={playingAt && darts.some((d) => d.id === playingAt) ? playingAt : null}
        myTurn={!!playingAt && myTurnAt(playingAt)}
        aim={aims.darts}
      />
      <Bowling3D
        stations={lanes}
        tables={tables}
        namesFor={namesFor}
        myStation={playingAt && lanes.some((l) => l.id === playingAt) ? playingAt : null}
        myTurn={!!playingAt && myTurnAt(playingAt)}
        aim={aims.bowl}
        onRolling={onRolling}
        quality={quality}
      />
    </group>
  );
}

/** Small helper for the HUD: is it my turn at this table? */
export function isMyTurn(t: TableState | undefined, me: string): boolean {
  if (!t || !t.game || gameOver(t)) return false;
  const seat = t.players.indexOf(me);
  return seat >= 0 && turnSeat(t) === seat;
}

