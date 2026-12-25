// The hairstyles the artists made for the characters, for anyone to wear: the
// messy bun, the pixie, the quiff and so on. Each was measured against the head
// it was made for, so here it is stretched to fit another head just as it did
// that one, and takes any colour. A style is loaded the first time somebody
// wears it (about 200 to 500 KB), and appears when it has arrived.

import * as THREE from 'three';
import { hairEdge, litAsHair } from './hairEdges';

export type Cap = 'messybun' | 'pixie' | 'curlycrop' | 'topbun' | 'lowbun' | 'quiff' | 'sidepart' | 'shaggy' | 'fade' | 'slick';
/** Combed back flat: long hair added to it starts behind the ears and at the nape. */
export const COMBED: ReadonlySet<Cap> = new Set(['messybun', 'topbun', 'lowbun', 'slick']);
export interface HeadSize { cx: number; cz: number; hw: number; hd: number; base: number; h: number }

interface Loaded { geometry: THREE.BufferGeometry; map: THREE.Texture }
const loads = new Map<Cap, Promise<Loaded>>();
/** Points, picture places, directions and corners, packed small (see harness notes in lobby-assets). */
function unpack(data: ArrayBuffer): THREE.BufferGeometry {
  const [n, m] = new Uint32Array(data, 0, 2); let at = 8;
  const g = new THREE.BufferGeometry();
  const p = new Int16Array(data, at, n * 3); at += n * 6;
  const uv = new Uint16Array(data, at, n * 2); at += n * 4;
  const nor = new Int8Array(data, at, n * 4); at += n * 4;
  const pos = new Float32Array(n * 3); for (let i = 0; i < pos.length; i++) pos[i] = (p[i] / 32767) * 3;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, at, m), 1));
  return g;
}
function load(id: Cap): Promise<Loaded> {
  let l = loads.get(id);
  if (!l) {
    // the combed back one is the low bun without its bun
    const map = new THREE.TextureLoader().loadAsync(`/lobby/hair/${id === 'slick' ? 'lowbun' : id}.webp`).then((t) => { t.flipY = false; t.anisotropy = 8; return t; });
    l = Promise.all([fetch(`/lobby/hair/${id}.bin`).then((r) => { if (!r.ok) throw new Error('hair'); return r.arrayBuffer(); }), map]).then(([d, t]) => ({ geometry: unpack(d), map: t }));
    loads.set(id, l);
    l.catch(() => loads.delete(id));
  }
  return l;
}

/** Puts a style on a head. `under`: nothing above this height shows (it is inside a hat). Returns the piece, in the model's space. */
export function capPiece(id: Cap, head: HeadSize, hex: string, hatY?: number): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, metalness: 0, envMapIntensity: 0.6, alphaTest: 0.34, side: THREE.DoubleSide });
  hairEdge(mat);
  mat.onBeforeCompile = (sh) => {
    litAsHair(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 lock = texture2D(map, vMapUv);
        diffuseColor.a = lock.a;
        diffuseColor.rgb *= 0.22 + 1.42 * lock.r;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'lobby-cap-2';
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = 'HairCap'; mesh.visible = false; mesh.userData.hair = true;
  mesh.position.set(head.cx, head.base, head.cz); mesh.scale.set(head.hw, head.h, head.hd);
  load(id).then(({ geometry, map }) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
    let index = geometry.index!;
    if (hatY !== undefined) {
      const cut = (hatY - head.base) / head.h; const p = geometry.getAttribute('position'); const keep: number[] = [];
      for (let i = 0; i < index.count; i += 3) if ([0, 1, 2].every((k) => p.getY(index.getX(i + k)) < cut)) for (let k = 0; k < 3; k++) keep.push(index.getX(i + k));
      index = new THREE.Uint16BufferAttribute(keep, 1);
    }
    g.setIndex(index);
    mesh.geometry = g; mat.map = map; mat.needsUpdate = true; mesh.visible = true;
  }).catch(() => { /* no connection: they keep the look without it */ });
  return mesh;
}
