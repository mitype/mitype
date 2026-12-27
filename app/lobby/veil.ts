import type * as THREE from 'three';

type Drawn = THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };

/** Leaves things out of the picture without unmounting them (or touching any light, which would make every material be prepared again). */
export class Veil {
  /** What each thing was drawn for before it was hidden. */
  private hidden: Map<THREE.Object3D, number> | null = null;
  private readonly name: string;
  constructor(name: string) { this.name = name; }
  set(scene: THREE.Object3D, on: boolean) {
    if (on === !!this.hidden) return;
    if (!on) {
      for (const [o, mask] of this.hidden ?? []) o.layers.mask = mask;
      this.hidden = null;
      return;
    }
    const list = new Map<THREE.Object3D, number>();
    const walk = (o: Drawn) => {
      if (o.userData.unveiled) return;
      // (one marked group can stand inside another: a second look would remember "hidden" as how it was)
      if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !list.has(o)) { list.set(o, o.layers.mask); o.layers.mask = 0; }
      for (const c of o.children) walk(c);
    };
    scene.traverse((o) => { if (o.userData.veil === this.name) walk(o); });
    this.hidden = list;
  }
}
