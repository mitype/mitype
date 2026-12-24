// Hidden, simple shapes that people bump into on the terrace. They are part of
// the club's own collision mesh (ClubColliders in Club.tsx), which is built
// once at the start, so they never depend on the garden's scenery loading.

import { DECK, DECK_STEPS, SOLIDS, TERRACE } from './gardenLayout';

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
      {/* fences, and the closed gate */}
      <Block x={x1 + 0.2} z={midZ} w={0.4} d={z1 - z0 + 1} h={4} />
      <Block x={midX} z={z0 - 0.2} w={x1 - x0 + 1} d={0.4} h={4} />
      <Block x={midX} z={z1 + 0.2} w={x1 - x0 + 1} d={0.4} h={4} />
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
