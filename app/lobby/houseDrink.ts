// Drinks from Bunny's bar, held the same way as the coffee mug:
//   oaks      the Seven Oaks Old Fashioned (earned): a rocks glass of glowing
//             amber with a big ice cube and an oak leaf garnish
//   lemonade  a tall glass of bright lemonade with a lemon slice
//   water     a tall glass of sparkling water with bubbles and a lime wedge
//   coffee    the white mug (makeMug)

import * as THREE from 'three';

export type DrinkKind = 'oaks' | 'lemonade' | 'water';
export const DRINK_KINDS: readonly DrinkKind[] = ['oaks', 'lemonade', 'water'];

function glass(r: number, h: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(r, r * 0.9, h, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  );
}

function base(r: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.012, 20),
    new THREE.MeshStandardMaterial({ color: '#fff6e6', roughness: 0.1, transparent: true, opacity: 0.55 }),
  );
  m.position.y = y;
  return m;
}

/** A liquid that glows a little (brighter than white, so the bloom picks it up). */
function liquid(r: number, h: number, y: number, colour: string, glow: number, opacity = 1): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r * 0.95, h, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(glow), toneMapped: false, transparent: opacity < 1, opacity }),
  );
  m.position.y = y;
  return m;
}

function slice(colour: string, r: number, x: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(1.3), toneMapped: false, side: THREE.DoubleSide }),
  );
  m.position.set(x, y, 0);
  m.rotation.set(0, Math.PI / 2, 0);
  return m;
}

function oldFashioned(g: THREE.Group) {
  const ice = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.042, 0.042),
    new THREE.MeshStandardMaterial({ color: '#f4fbff', roughness: 0.05, transparent: true, opacity: 0.6 }),
  );
  ice.position.y = 0.014;
  ice.rotation.set(0.3, 0.5, 0.1);
  const leaf = slice('#3aa86c', 0.018, 0.036, 0.05);
  leaf.scale.set(1, 1.7, 1);
  leaf.rotation.z = 0.5;
  g.add(base(0.042, -0.038), liquid(0.041, 0.05, -0.006, '#ffb347', 1.6), ice, glass(0.046, 0.09), leaf);
}

function lemonade(g: THREE.Group) {
  g.add(base(0.034, -0.062), liquid(0.033, 0.11, -0.005, '#ffe25a', 1.25), glass(0.037, 0.14), slice('#ffd23f', 0.024, 0.034, 0.055));
}

function sparklingWater(g: THREE.Group) {
  const bubbleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8fbff').multiplyScalar(1.4), toneMapped: false });
  const bubbleGeo = new THREE.SphereGeometry(0.004, 6, 4);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(bubbleGeo, bubbleMat);
    const a = i * 2.4;
    b.position.set(Math.cos(a) * 0.018, -0.05 + i * 0.011, Math.sin(a) * 0.018);
    g.add(b);
  }
  g.add(base(0.034, -0.062), liquid(0.033, 0.11, -0.005, '#9fe6ff', 0.9, 0.45), glass(0.037, 0.14), slice('#7ed957', 0.02, 0.034, 0.055));
}

/** Builds a drink (about 9 to 14 cm tall), hidden until someone holds it. */
export function makeDrink(kind: DrinkKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'oaks') oldFashioned(g);
  else if (kind === 'lemonade') lemonade(g);
  else sparklingWater(g);
  g.visible = false;
  return g;
}

/** The coffee mug (about 10 cm tall), hidden until someone holds it. */
export function makeMug(): THREE.Group {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.036, 0.1, 18),
    new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.3 }),
  );
  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(0.038, 18),
    new THREE.MeshStandardMaterial({ color: '#3a2214', roughness: 0.2 }),
  );
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.045;
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.007, 8, 16),
    new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.3 }),
  );
  handle.position.x = 0.05;
  handle.rotation.z = Math.PI / 2;
  g.add(cup, coffee, handle);
  g.visible = false;
  return g;
}

/** How far below its centre each drink's base is, to stand it on a table. */
export const CUP_BASE: Record<DrinkKind | 'coffee', number> = { coffee: 0.05, oaks: 0.045, lemonade: 0.068, water: 0.068 };

/** A drink standing on its own (on a table, the counter or the floor). */
export function makeCup(kind: DrinkKind | 'coffee'): THREE.Group {
  const g = kind === 'coffee' ? makeMug() : makeDrink(kind);
  g.visible = true;
  return g;
}
