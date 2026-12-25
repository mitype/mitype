// One program for as many surfaces as possible.
//
// The first time a device visits, its graphics card has to prepare a program
// for every KIND of surface, and on a computer each lit kind takes more than
// half a second, however little of it is on screen. So everything lit here uses
// the same program wherever it can: joined shapes (stillMerge.ts) carry their
// colour, polish and glow on their corners, and anything without those reads
// "no change" and uses its own settings.
//
// An attribute a shape does not have reads (0, 0, 0, 1), so what the corners
// carry is written the other way round: aTint is what is taken away from the
// colour, aSurf.xyz what is taken away from polish, metal and lacquer.
//
// Must run before the first material is drawn.

import * as THREE from 'three';

const swap = (code: string, from: string, to: string) => {
  if (!code.includes(from)) throw new Error(`oneSurface: ${from}`);
  return code.replace(from, to);
};

/** The library's own lit shader, able to read a joined shape's corners. */
export function withCorners(vertex: string, fragment: string): { vertex: string; fragment: string } {
  let v = swap(vertex, '#include <common>', '#include <common>\nattribute vec4 aTint; attribute vec4 aSurf; attribute vec3 aGlow; varying vec3 vTint; varying vec4 vSurf; varying vec3 vGlow;');
  v = swap(v, '#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint.rgb; vSurf = aSurf; vGlow = aGlow;');
  let f = swap(fragment, '#include <common>', '#include <common>\nvarying vec3 vTint; varying vec4 vSurf; varying vec3 vGlow;');
  f = swap(f, '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - vTint;');
  f = swap(f, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor *= 1.0 - vSurf.x; metalnessFactor *= 1.0 - vSurf.y;');
  // (on velvet the glow is the colour of its sheen)
  f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifndef USE_SHEEN\ntotalEmissiveRadiance += vGlow;\n#endif');
  return { vertex: v, fragment: f };
}

export function withCornerCoat(chunk: string): string {
  let c = swap(chunk, 'material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * ( 1.0 - vSurf.z );');
  c = swap(c, 'material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = clearcoatRoughness * vSurf.w;');
  c = swap(c, 'material.sheenColor = sheenColor;', 'material.sheenColor = sheenColor + vGlow;');
  return swap(c, 'material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );', 'material.sheenRoughness = clamp( sheenRoughness * ( 1.0 - vSurf.z ), 0.0001, 1.0 );');
}

let done = false;
export function oneSurface() {
  if (done) return;
  done = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.lights_physical_fragment = withCornerCoat(chunks.lights_physical_fragment);
  for (const lib of [THREE.ShaderLib.physical, THREE.ShaderLib.standard]) {
    const { vertex, fragment } = withCorners(lib.vertexShader, lib.fragmentShader);
    lib.vertexShader = vertex;
    lib.fragmentShader = fragment;
  }
}

const dot = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
let white: THREE.Texture | null = null;
let flat: THREE.Texture | null = null;
/** A picture of plain white: changes nothing. */
export const plainMap = () => (white ??= dot(255, 255, 255));
/** A relief with no relief in it. */
export const flatRelief = () => (flat ??= dot(128, 128, 255));

/** Lacquer without a picture gets a plain white one, velvet without a weave a flat one: then all lacquer, and all velvet, is one kind. */
export function kinOf(mat: THREE.Material): void {
  const m = mat as THREE.MeshPhysicalMaterial;
  if (!m.isMeshPhysicalMaterial || m.vertexColors) return;
  if (m.clearcoat > 0 && !m.map && !m.normalMap) { m.map = plainMap(); m.needsUpdate = true; }
  if (m.sheen > 0 && !m.normalMap && !m.map) { m.normalMap = flatRelief(); m.needsUpdate = true; }
}
export function makeKin(root: THREE.Object3D): void {
  root.traverse((o) => {
    const { material } = o as THREE.Mesh;
    if (!material || o.userData.joined) return;
    for (const m of Array.isArray(material) ? material : [material]) kinOf(m);
  });
}
