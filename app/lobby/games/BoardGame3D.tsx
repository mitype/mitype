'use client';
// A games table with a chess or checkers board, two chairs, and the pieces of
// the current game. When it is your turn you tap a piece, then a highlighted
// square. Player 1 (white, or red) sits on the -x side.

import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { Still } from '../Still';
import { BOARD_SQUARE, BOARD_TABLE, type Station } from './stations';
import type { TableState } from './gameStore';
import { colourOf, legalMoves, type ChessState } from './chessRules';
import { checkersMoves, sideOf, type CheckersState } from './checkersRules';
import { disposeAll } from '../atriumTextures';

const TOP = BOARD_TABLE.height;
const BOARD_Y = TOP + 0.018;

/** World position of a square: rank (row) runs along x away from player 1, file (column) along z. */
function squarePos(cx: number, cz: number, sq: number): [number, number] {
  const row = sq >> 3;
  const col = sq & 7;
  return [cx + (row - 3.5) * BOARD_SQUARE, cz + (col - 3.5) * BOARD_SQUARE];
}

// --- piece shapes (lathe profiles, metres) ---------------------------------

function lathe(points: Array<[number, number]>): THREE.LatheGeometry {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 20);
}

function buildPieceGeometries() {
  const base: Array<[number, number]> = [[0, 0], [0.019, 0], [0.019, 0.004], [0.015, 0.008]];
  const g: Record<string, THREE.BufferGeometry> = {
    p: lathe([...base, [0.008, 0.02], [0.006, 0.026], [0.011, 0.031], [0.009, 0.038], [0, 0.04]]),
    r: lathe([...base, [0.012, 0.012], [0.011, 0.034], [0.015, 0.036], [0.015, 0.045], [0.009, 0.045], [0.009, 0.041], [0, 0.041]]),
    b: lathe([...base, [0.008, 0.022], [0.006, 0.03], [0.011, 0.036], [0.01, 0.046], [0.004, 0.054], [0.005, 0.057], [0, 0.058]]),
    q: lathe([...base, [0.009, 0.024], [0.007, 0.038], [0.014, 0.05], [0.01, 0.054], [0.006, 0.058], [0.005, 0.062], [0, 0.063]]),
    k: lathe([...base, [0.01, 0.026], [0.008, 0.044], [0.014, 0.054], [0.012, 0.058], [0.004, 0.06], [0, 0.06]]),
    n: lathe([...base, [0.011, 0.014], [0.01, 0.022], [0, 0.022]]),
    // knight head, added on top of its base
    nHead: new THREE.BoxGeometry(0.012, 0.03, 0.022).translate(0, 0.036, 0.002),
    kCross: new THREE.BoxGeometry(0.004, 0.016, 0.004).translate(0, 0.067, 0),
    checker: new THREE.CylinderGeometry(0.024, 0.024, 0.01, 28).translate(0, 0.005, 0),
  };
  return g;
}

interface Props {
  station: Station;
  table: TableState;
  /** My seat at this table, or -1. */
  mySeat: number;
  myTurn: boolean;
  onMove: (from: number, to: number) => void;
}

export function BoardGame3D({ station, table, mySeat, myTurn, onMove }: Props) {
  const geo = useMemo(() => buildPieceGeometries(), []);
  const mats = useMemo(() => ({
    wood: new THREE.MeshPhysicalMaterial({ color: '#1c1621', roughness: 0.35, clearcoat: 0.8 }),
    leg: new THREE.MeshStandardMaterial({ color: '#2b2833', metalness: 0.8, roughness: 0.3 }),
    light: new THREE.MeshStandardMaterial({ color: '#e9dfcb', roughness: 0.5, emissive: new THREE.Color('#3a342a'), emissiveIntensity: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: station.kind === 'chess' ? '#5b4636' : '#2a2a32', roughness: 0.5 }),
    frame: new THREE.MeshStandardMaterial({ color: '#16121a', roughness: 0.3, metalness: 0.4 }),
    white: new THREE.MeshPhysicalMaterial({ color: '#f6f1e8', roughness: 0.3, clearcoat: 0.6, emissive: new THREE.Color('#5a554c'), emissiveIntensity: 0.35 }),
    black: new THREE.MeshPhysicalMaterial({ color: '#232029', roughness: 0.25, clearcoat: 0.8 }),
    red: new THREE.MeshPhysicalMaterial({ color: '#c8283f', roughness: 0.3, clearcoat: 0.7 }),
    gold: new THREE.MeshStandardMaterial({ color: '#e2b65a', metalness: 0.9, roughness: 0.25 }),
    chair: new THREE.MeshPhysicalMaterial({ color: '#3a3548', roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color('#8fd8ff') }),
    select: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2e8f').multiplyScalar(1.6), transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false }),
    target: new THREE.MeshBasicMaterial({ color: new THREE.Color('#38d6ff').multiplyScalar(1.6), transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false }),
    last: new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.25, depthWrite: false }),
  }), [station.kind]);
  useEffect(() => () => { disposeAll(Object.values(geo)); disposeAll(Object.values(mats)); }, [geo, mats]);

  const [selected, setSelected] = useState(-1);
  const game = table.game;
  const chess = game?.kind === 'chess' ? game.s : null;
  const checkers = game?.kind === 'checkers' ? game.s : null;
  const board = chess?.board ?? checkers?.board ?? null;
  const last = chess?.last ?? checkers?.last ?? null;

  // Legal destinations for the selected piece (only on my turn).
  const targets = useMemo(() => {
    if (!myTurn || selected < 0) return [] as number[];
    if (chess) return legalMoves(chess).filter((m) => m.from === selected).map((m) => m.to);
    if (checkers) return checkersMoves(checkers).filter((m) => m.from === selected).map((m) => m.to);
    return [];
  }, [myTurn, selected, chess, checkers]);

  // A forced checkers jump chain keeps the same piece selected.
  const chain = checkers?.chain ?? -1;
  const activeSelected = chain >= 0 && myTurn ? chain : selected;

  const mine = (piece: string) => {
    if (!piece || mySeat < 0) return false;
    if (chess) return colourOf(piece) === (mySeat === 0 ? 'w' : 'b');
    if (checkers) return sideOf(piece) === (mySeat === 0 ? 'r' : 'b');
    return false;
  };

  const tapSquare = (sq: number) => (e: ThreeEvent<PointerEvent>) => {
    if (!myTurn || !board) return;
    e.stopPropagation();
    if (targets.includes(sq)) {
      onMove(activeSelected, sq);
      setSelected(-1);
      return;
    }
    if (chain >= 0) return;
    setSelected(mine(board[sq]) ? sq : -1);
  };

  const { x: cx, z: cz } = station;
  const squares = Array.from({ length: 64 }, (_, sq) => sq);

  return (
    <group>
      <Still>
      {/* table */}
      <RoundedBox args={[BOARD_TABLE.size, 0.04, BOARD_TABLE.size]} radius={0.015} smoothness={2} position={[cx, TOP - 0.02, cz]} material={mats.wood} />
      <mesh position={[cx, TOP / 2 - 0.02, cz]} material={mats.leg}>
        <cylinderGeometry args={[0.04, 0.05, TOP - 0.04, 12]} />
      </mesh>
      <mesh position={[cx, 0.01, cz]} material={mats.leg}>
        <cylinderGeometry args={[0.26, 0.28, 0.02, 24]} />
      </mesh>
      {/* chairs */}
      {[-1, 1].map((side) => (
        <group key={side} position={[cx + side * BOARD_TABLE.chairOffset, 0, cz]} rotation={[0, side < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <RoundedBox args={[0.46, 0.08, 0.44]} radius={0.03} smoothness={2} position={[0, BOARD_TABLE.chairSeat - 0.04, 0]} material={mats.chair} />
          <RoundedBox args={[0.46, 0.42, 0.06]} radius={0.03} smoothness={2} position={[0, BOARD_TABLE.chairSeat + 0.22, -0.2]} material={mats.chair} />
          <mesh position={[0, (BOARD_TABLE.chairSeat - 0.08) / 2, 0]} material={mats.leg}>
            <cylinderGeometry args={[0.025, 0.03, BOARD_TABLE.chairSeat - 0.08, 10]} />
          </mesh>
          <mesh position={[0, 0.01, 0]} material={mats.leg}>
            <cylinderGeometry args={[0.2, 0.22, 0.02, 18]} />
          </mesh>
        </group>
      ))}
      {/* board */}
      <mesh position={[cx, BOARD_Y - 0.006, cz]} material={mats.frame}>
        <boxGeometry args={[BOARD_SQUARE * 8 + 0.04, 0.012, BOARD_SQUARE * 8 + 0.04]} />
      </mesh>
      {squares.map((sq) => {
        const [x, z] = squarePos(cx, cz, sq);
        const darkSquare = ((sq >> 3) + (sq & 7)) % 2 === 0;
        return (
          <mesh
            key={sq}
            position={[x, BOARD_Y + 0.0005, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={darkSquare ? mats.dark : mats.light}
            onPointerDown={tapSquare(sq)}
          >
            <planeGeometry args={[BOARD_SQUARE, BOARD_SQUARE]} />
          </mesh>
        );
      })}
      </Still>
      {/* highlights */}
      {last && [last.from, last.to].map((sq) => {
        const [x, z] = squarePos(cx, cz, sq);
        return (
          <mesh key={`l${sq}`} position={[x, BOARD_Y + 0.001, z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.last} renderOrder={2}>
            <planeGeometry args={[BOARD_SQUARE, BOARD_SQUARE]} />
          </mesh>
        );
      })}
      {myTurn && activeSelected >= 0 && (() => {
        const [x, z] = squarePos(cx, cz, activeSelected);
        return (
          <mesh position={[x, BOARD_Y + 0.0015, z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.select} renderOrder={3}>
            <planeGeometry args={[BOARD_SQUARE, BOARD_SQUARE]} />
          </mesh>
        );
      })()}
      {targets.map((sq) => {
        const [x, z] = squarePos(cx, cz, sq);
        return (
          <mesh key={`t${sq}`} position={[x, BOARD_Y + 0.002, z]} rotation={[-Math.PI / 2, 0, 0]} material={mats.target} renderOrder={3} onPointerDown={tapSquare(sq)}>
            <circleGeometry args={[0.012, 16]} />
          </mesh>
        );
      })}
      {/* pieces */}
      {board && board.map((piece, sq) => {
        if (!piece) return null;
        const [x, z] = squarePos(cx, cz, sq);
        if (checkers) {
          const red = piece.toLowerCase() === 'r';
          const king = piece === 'R' || piece === 'B';
          return (
            <group key={sq} position={[x, BOARD_Y, z]} onPointerDown={tapSquare(sq)}>
              <mesh geometry={geo.checker} material={red ? mats.red : mats.black} />
              {king && <mesh geometry={geo.checker} material={red ? mats.red : mats.black} position={[0, 0.01, 0]} />}
              {king && (
                <mesh position={[0, 0.0205, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.gold}>
                  <torusGeometry args={[0.014, 0.002, 6, 20]} />
                </mesh>
              )}
            </group>
          );
        }
        const type = piece.toLowerCase();
        const white = piece === piece.toUpperCase();
        const mat = white ? mats.white : mats.black;
        // Knights face the opponent.
        const face = white ? -Math.PI / 2 : Math.PI / 2;
        return (
          <group key={sq} position={[x, BOARD_Y, z]} rotation={[0, face, 0]} onPointerDown={tapSquare(sq)}>
            <mesh geometry={geo[type]} material={mat} />
            {type === 'n' && <mesh geometry={geo.nHead} material={mat} rotation={[0.35, 0, 0]} />}
            {type === 'k' && <mesh geometry={geo.kCross} material={mats.gold} />}
          </group>
        );
      })}
    </group>
  );
}

export type { ChessState, CheckersState };
