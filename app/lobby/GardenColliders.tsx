// Hidden, simple shapes that people bump into on the terrace. They are part of
// the club's own collision mesh (ClubColliders in Club.tsx), which is built
// once at the start, so they never depend on the garden's scenery loading.

import {
  BEDS, BED_TREES, DECK, DECK_BENCHES, DECK_PLANTERS, DECK_STEPS, FIRE, HEDGES, LOUNGE_TABLE, POSTS, SECTIONAL, SHADE_TREE, TERRACE,
} from './gardenLayout';
import type { Box } from './clubLayout';

function Solid({ x, z, w, d, h, y = 0 }: Box) {
  return (
    <mesh position={[x, y + h / 2, z]}>
      <boxGeometry args={[w, h, d]} />
    </mesh>
  );
}

function Post({ x, z, r, h = 3 }: { x: number; z: number; r: number; h?: number }) {
  return (
    <mesh position={[x, h / 2, z]}>
      <cylinderGeometry args={[r, r, h, 12]} />
    </mesh>
  );
}

export function TerraceColliders() {
  const { x0, x1, z0, z1 } = TERRACE;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const run = DECK_STEPS.depth * DECK_STEPS.count;
  const slope = Math.atan2(DECK.height, run);
  const { back, side, depth } = DECK_BENCHES;
  const { long, short } = SECTIONAL;
  return (
    <>
      {/* ground (top at y = 0) */}
      <Solid x={midX} z={midZ} w={x1 - x0 + 2} d={z1 - z0 + 1} h={0.2} y={-0.2} />
      {/* fence, and the closed gate */}
      <Solid x={x1 + 0.2} z={midZ} w={0.4} d={z1 - z0 + 1} h={4} />
      <Solid x={midX} z={z0 - 0.2} w={x1 - x0 + 1} d={0.4} h={4} />
      <Solid x={midX} z={z1 + 0.2} w={x1 - x0 + 1} d={0.4} h={4} />
      {/* deck, and a gentle ramp over its steps */}
      <Solid x={(DECK.x0 + DECK.x1) / 2} z={(DECK.z0 + DECK.z1) / 2} w={DECK.x1 - DECK.x0} d={DECK.z1 - DECK.z0} h={DECK.height} />
      <mesh position={[(DECK_STEPS.x0 + DECK_STEPS.x1) / 2, DECK.height / 2 - 0.02, DECK.z1 + run / 2]} rotation={[slope, 0, 0]}>
        <boxGeometry args={[DECK_STEPS.x1 - DECK_STEPS.x0, 0.04, Math.hypot(run, DECK.height)]} />
      </mesh>
      <Post x={FIRE.x} z={FIRE.z} r={FIRE.r + 0.1} h={1.2} />
      <Solid x={back.x} z={back.z} w={back.length + 0.3} d={depth + 0.2} h={0.9} y={DECK.height} />
      <Solid x={side.x} z={side.z} w={depth + 0.2} d={side.length + 0.3} h={0.9} y={DECK.height} />
      {DECK_PLANTERS.map((p, i) => <Solid key={`p${i}`} {...p} h={1.2} />)}
      {HEDGES.map((p, i) => <Solid key={`h${i}`} {...p} h={1.2} />)}
      {BEDS.map((p, i) => <Solid key={`b${i}`} {...p} h={1.2} />)}
      <Solid x={long.x} z={long.z} w={long.length} d={SECTIONAL.depth} h={0.9} />
      <Solid x={short.x} z={short.z} w={SECTIONAL.depth} d={short.length} h={0.9} />
      <Solid {...LOUNGE_TABLE} h={0.5} />
      <Post x={SHADE_TREE.x} z={SHADE_TREE.z} r={SHADE_TREE.r + 0.08} />
      {BED_TREES.map((t, i) => <Post key={`t${i}`} x={t.x} z={t.z} r={0.12} />)}
      {POSTS.map((t, i) => <Post key={`o${i}`} x={t.x} z={t.z} r={0.1} />)}
    </>
  );
}
