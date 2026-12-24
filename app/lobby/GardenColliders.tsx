// Hidden, simple shapes that people bump into on the terrace. They are part of
// the club's own collision mesh (ClubColliders in Club.tsx), which is built
// once at the start, so they never depend on the garden's scenery loading.

import { useMemo } from 'react';
import * as THREE from 'three';
import { DECK, DECK_STEPS, GATE, SOLIDS, TERRACE } from './gardenLayout';
import { DOCK, WALK_LENGTH, WALK_WIDTH, deckHeight, walkAt } from './forestPath';

function Block({ x, z, w, d, h, y = 0 }: { x: number; z: number; w: number; d: number; h: number; y?: number }) {
  return (
    <mesh position={[x, y + h / 2, z]}>
      <boxGeometry args={[w, h, d]} />
    </mesh>
  );
}

export function TerraceColliders() {
  const { x0, x1, z0, z1 } = TERRACE;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const run = DECK_STEPS.depth * DECK_STEPS.count;
  const slope = Math.atan2(DECK.height, run);
  return (
    <>
      {/* ground (top at y = 0) */}
      <Block x={midX} z={midZ} w={x1 - x0 + 2} d={z1 - z0 + 1} h={0.2} y={-0.2} />
      {/* fences, with a gap at the gate (LocalPlayer keeps it shut until the forest is ready) */}
      <Block x={x1 + 0.2} z={midZ} w={0.4} d={z1 - z0 + 1} h={4} />
      <Block x={midX} z={z0 - 0.2} w={x1 - x0 + 1} d={0.4} h={4} />
      <Block x={(x0 - 0.5 + GATE.x - GATE.w / 2) / 2} z={z1 + 0.2} w={GATE.x - GATE.w / 2 - x0 + 0.5} d={0.4} h={4} />
      <Block x={(x1 + 0.5 + GATE.x + GATE.w / 2) / 2} z={z1 + 0.2} w={x1 + 0.5 - GATE.x - GATE.w / 2} d={0.4} h={4} />
      <BoardwalkCollider />
      <Block x={x0 - 0.15} z={(z0 - 9) / 2} w={0.4} d={-9 - z0} h={4} />
      {/* deck, and a gentle ramp over its steps */}
      <Block x={(DECK.x0 + DECK.x1) / 2} z={(DECK.z0 + DECK.z1) / 2} w={DECK.x1 - DECK.x0} d={DECK.z1 - DECK.z0} h={DECK.height} />
      <mesh position={[(DECK_STEPS.x0 + DECK_STEPS.x1) / 2, DECK.height / 2 - 0.02, DECK.z1 + run / 2]} rotation={[slope, 0, 0]}>
        <boxGeometry args={[DECK_STEPS.x1 - DECK_STEPS.x0, 0.04, Math.hypot(run, DECK.height)]} />
      </mesh>
      {SOLIDS.map((s, i) => (s.r !== undefined ? (
        <mesh key={i} position={[s.x, s.h / 2, s.z]}>
          <cylinderGeometry args={[s.r, s.r, s.h, 12]} />
        </mesh>
      ) : <Block key={i} x={s.x} z={s.z} w={s.w ?? 0} d={s.d ?? 0} h={s.h} />))}
    </>
  );
}

/** The boardwalk and the dock: boards to stand on, and unseen rails so nobody steps off into the water. */
function boardwalkShape(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const n = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };
  const half = WALK_WIDTH / 2;
  const end = WALK_LENGTH - 0.75;
  const at = (s: number) => {
    const p = walkAt(s);
    const y = deckHeight(s);
    return { l: [p.x - p.dz * half, y, p.z + p.dx * half], r: [p.x + p.dz * half, y, p.z - p.dx * half] };
  };
  const up = (p: number[], by: number) => [p[0], p[1] + by, p[2]];
  for (let s = 0; s < WALK_LENGTH; s += 0.5) {
    const a = at(s);
    const b = at(Math.min(WALK_LENGTH, s + 0.5));
    quad(a.l, b.l, a.r, b.r);
    // the rails stop where the walk opens on to the dock
    if (s + 0.5 > end) continue;
    quad(up(a.l, -0.3), up(b.l, -0.3), up(a.l, 2.6), up(b.l, 2.6));
    quad(up(a.r, 2.6), up(b.r, 2.6), up(a.r, -0.3), up(b.r, -0.3));
  }
  // from the terrace to the first board
  quad([GATE.x - half, 0, TERRACE.z1 - 0.4], [GATE.x - half, 0.02, TERRACE.z1 + 0.2], [GATE.x + half, 0, TERRACE.z1 - 0.4], [GATE.x + half, 0.02, TERRACE.z1 + 0.2]);
  const { x0, x1, z0, z1, y } = DOCK;
  quad([x0, y, z0], [x0, y, z1], [x1, y, z0], [x1, y, z1]);
  const wall = (ax: number, az: number, bx: number, bz: number) => quad([ax, -0.3, az], [bx, -0.3, bz], [ax, 2.6, az], [bx, 2.6, bz]);
  wall(x0, z1, x1, z1);
  wall(x0, z0, x0, z1);
  wall(x1, z0, x1, z1);
  // the back of the dock, either side of the walk
  const mouth = at(end);
  const [lx, rx] = [Math.min(mouth.l[0], mouth.r[0]), Math.max(mouth.l[0], mouth.r[0])];
  wall(x0, z0, lx, z0);
  wall(rx, z0, x1, z0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function BoardwalkCollider() {
  const shape = useMemo(() => boardwalkShape(), []);
  return <mesh geometry={shape}><meshBasicMaterial side={THREE.DoubleSide} /></mesh>;
}
