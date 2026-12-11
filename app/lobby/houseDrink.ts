// The Seven Oaks Old Fashioned: the house drink, earned with the drink perk.
// A short rocks glass of glowing amber with a big ice cube and an oak leaf
// garnish, held the same way as the coffee mug.

import * as THREE from 'three';

/** Builds the glass (about 9 cm tall), hidden until someone holds it. */
export function makeHouseDrink(): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.042, 0.09, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  );
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.014, 20),
    new THREE.MeshStandardMaterial({ color: '#fff6e6', roughness: 0.1, transparent: true, opacity: 0.55 }),
  );
  base.position.y = -0.038;
  // glowing amber, brighter than white so the bloom picks it up
  const drink = new THREE.Mesh(
    new THREE.CylinderGeometry(0.041, 0.039, 0.05, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb347').multiplyScalar(1.6), toneMapped: false }),
  );
  drink.position.y = -0.006;
  const ice = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.042, 0.042),
    new THREE.MeshStandardMaterial({ color: '#f4fbff', roughness: 0.05, transparent: true, opacity: 0.6 }),
  );
  ice.position.y = 0.014;
  ice.rotation.set(0.3, 0.5, 0.1);
  const leaf = new THREE.Mesh(
    new THREE.CircleGeometry(0.018, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#3aa86c').multiplyScalar(1.4), toneMapped: false, side: THREE.DoubleSide }),
  );
  leaf.scale.set(1, 1.7, 1);
  leaf.position.set(0.036, 0.05, 0);
  leaf.rotation.set(0, Math.PI / 2, 0.5);
  g.add(base, drink, ice, glass, leaf);
  g.visible = false;
  return g;
}
