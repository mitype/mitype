// Joins things that never move into a few big shapes.
//
// The club is built from about eight hundred separate boxes, cushions and
// strips, and each one is a separate order to the graphics card, every frame,
// twice (the floor mirrors the room). Here everything that stays put is joined
// into a handful of shapes. Plain surfaces (no picture on them) share one
// material and carry their own colour, polish and glow along on each corner,
// so they look exactly as they did.

import * as THREE from 'three';

type Lit = THREE.MeshStandardMaterial;
type Coated = THREE.MeshPhysicalMaterial;
/** Which shared material a thing can use; null: it keeps its own. */
type Family = 'plain' | 'coated' | 'velvet' | 'light' | null;

interface Item { mesh: THREE.Mesh; mat: THREE.Material; family: Family }
export interface Joined { meshes: THREE.Mesh[]; taken: THREE.Mesh[]; dispose: () => void }

/** Where the club ends and the games wing begins: joined apart, so what is behind you is not drawn. */
const WING_Z = 9;

const noPicture = (m: Lit) => !m.map && !m.normalMap && !m.bumpMap && !m.emissiveMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.alphaMap && !m.envMap && !m.lightMap;
const glowOf = (m: Lit) => m.emissive.clone().multiplyScalar(m.emissiveIntensity);

export function familyOf(mat: THREE.Material): Family {
  if (mat.transparent || mat.alphaTest > 0 || mat.vertexColors || mat.side !== THREE.FrontSide || !mat.depthWrite || !mat.depthTest || mat.polygonOffset || mat.userData.live || mat.blending !== THREE.NormalBlending) return null;
  if (mat.type === 'MeshBasicMaterial') return !(mat as THREE.MeshBasicMaterial).map && !(mat as THREE.MeshBasicMaterial).toneMapped ? 'light' : null;
  if (mat.type !== 'MeshStandardMaterial' && mat.type !== 'MeshPhysicalMaterial') return null;
  const m = mat as Lit;
  const g = glowOf(m);
  if (!noPicture(m) || m.flatShading || Math.max(g.r, g.g, g.b) > 1 || m.envMapIntensity !== 1) return null;
  if (mat.type === 'MeshStandardMaterial') return 'plain';
  const p = mat as Coated;
  if (p.transmission || p.iridescence || p.anisotropy || p.specularIntensity !== 1 || Math.abs(p.ior - 1.5) > 1e-6 || p.clearcoatMap || p.clearcoatNormalMap || p.specularColor.getHex() !== 0xffffff) return null;
  if (p.sheen > 0) return p.clearcoat > 0 || Math.max(g.r, g.g, g.b) > 0 ? null : 'velvet';
  return p.clearcoat > 0 ? 'coated' : 'plain';
}

const swap = (code: string, from: string, to: string) => {
  if (!code.includes(from)) throw new Error(`stillMerge: ${from}`);
  return code.replace(from, to);
};

/** A material that reads its polish, metal, lacquer and glow (or velvet sheen) from the shape. */
export function sharedMaterial(family: Exclude<Family, null>): THREE.Material {
  if (family === 'light') return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mat = family === 'plain' ? new THREE.MeshStandardMaterial({ vertexColors: true })
    : new THREE.MeshPhysicalMaterial(family === 'coated' ? { vertexColors: true, clearcoat: 1 } : { vertexColors: true, sheen: 1 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aSurf; attribute vec3 aGlow; varying vec4 vSurf; varying vec3 vGlow;');
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vGlow = aGlow;');
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec4 vSurf; varying vec3 vGlow;');
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;');
    f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
    if (family === 'velvet') {
      let phys = THREE.ShaderChunk.lights_physical_fragment;
      phys = swap(phys, 'material.sheenColor = sheenColor;', 'material.sheenColor = vGlow;');
      phys = swap(phys, 'material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );', 'material.sheenRoughness = clamp( vSurf.z, 0.0001, 1.0 );');
      f = swap(f, '#include <lights_physical_fragment>', phys);
    } else {
      f = swap(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;');
      if (family === 'coated') {
        let phys = THREE.ShaderChunk.lights_physical_fragment;
        phys = swap(phys, 'material.clearcoat = clearcoat;', 'material.clearcoat = vSurf.z;');
        phys = swap(phys, 'material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = vSurf.w;');
        f = swap(f, '#include <lights_physical_fragment>', phys);
      }
    }
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `still-${family}`;
  return mat;
}

/** Colour, polish and glow of one thing: rgb, then (polish, metal, lacquer, its polish) or (polish, metal, sheen polish), then glow or sheen colour. */
function looksOf(it: Item): { c: THREE.Color; s: [number, number, number, number]; g: THREE.Color } {
  const none = new THREE.Color(0, 0, 0);
  if (it.family === 'light') return { c: (it.mat as THREE.MeshBasicMaterial).color, s: [0, 0, 0, 0], g: none };
  const m = it.mat as Lit;
  if (it.family === 'plain') return { c: m.color, s: [m.roughness, m.metalness, 0, 0], g: glowOf(m) };
  const p = it.mat as Coated;
  if (it.family === 'coated') return { c: p.color, s: [p.roughness, p.metalness, p.clearcoat, p.clearcoatRoughness], g: glowOf(p) };
  return { c: p.color, s: [p.roughness, p.metalness, p.sheenRoughness, 0], g: p.sheenColor.clone().multiplyScalar(p.sheen) };
}

/** Several things, joined where they stand. `own`: they keep a material of their own, so only the shape and where the picture goes. */
export function joinShapes(items: Item[], own: boolean, joints?: Map<THREE.Object3D, number>): THREE.BufferGeometry {
  let nv = 0; let ni = 0;
  for (const { mesh: { geometry: g } } of items) { const n = g.attributes.position.count; nv += n; ni += g.index ? g.index.count : n; }
  const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3);
  const uv = own ? new Float32Array(nv * 2) : null;
  const lights = items[0].family === 'light';
  const col = own ? null : lights ? new Float32Array(nv * 3) : new Uint16Array(nv * 4);
  const surf = own || lights ? null : new Uint8Array(nv * 4);
  const glow = own || lights ? null : new Uint16Array(nv * 4);
  const who = joints ? new Uint16Array(nv * 4) : null; const pull = joints ? new Uint8Array(nv * 4) : null;
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v = new THREE.Vector3(); const nm = new THREE.Matrix3();
  let o = 0; let q = 0;
  const part = (x: number, most: number) => Math.round(Math.min(1, Math.max(0, x)) * most);
  for (const it of items) {
    const { geometry: g, matrixWorld: w } = it.mesh;
    const p = g.attributes.position; const n = g.attributes.normal; const u = g.attributes.uv;
    nm.getNormalMatrix(w);
    const flip = w.determinant() < 0;
    const look = own ? null : looksOf(it);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(w).toArray(pos, (o + i) * 3);
      if (n) v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, (o + i) * 3);
      if (uv && u) { uv[(o + i) * 2] = u.getX(i); uv[(o + i) * 2 + 1] = u.getY(i); }
      if (who && pull) { who[(o + i) * 4] = joints?.get(it.mesh.parent as THREE.Object3D) ?? 0; pull[(o + i) * 4] = 255; }
      if (!look || !col) continue;
      if (lights) { look.c.toArray(col, (o + i) * 3); continue; }
      const k = (o + i) * 4;
      col[k] = part(look.c.r, 65535); col[k + 1] = part(look.c.g, 65535); col[k + 2] = part(look.c.b, 65535); col[k + 3] = 65535;
      if (surf) for (let j = 0; j < 4; j++) surf[k + j] = part(look.s[j], 255);
      if (glow) { glow[k] = part(look.g.r, 65535); glow[k + 1] = part(look.g.g, 65535); glow[k + 2] = part(look.g.b, 65535); }
    }
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i += 3) for (let j = 0; j < 3; j++) {
      const at = i + (flip ? 2 - j : j);
      index[q++] = o + (g.index ? g.index.getX(at) : at);
    }
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', lights ? new THREE.BufferAttribute(col, 3) : new THREE.BufferAttribute(col, 4, true));
  if (surf) out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4, true));
  if (glow) out.setAttribute('aGlow', new THREE.BufferAttribute(glow, 4, true));
  if (who && pull) { out.setAttribute('skinIndex', new THREE.BufferAttribute(who, 4)); out.setAttribute('skinWeight', new THREE.BufferAttribute(pull, 4, true)); }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  return out;
}

/** Everything under these groups that can be joined. `userData.live` on a thing or a material keeps it out. */
function gather(roots: Iterable<THREE.Object3D>): Item[] {
  const out: Item[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.userData.live) return;
    const m = o as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean };
    if (m.isMesh && !m.isSkinnedMesh && !m.isInstancedMesh && !Array.isArray(m.material) && m.geometry.attributes.position && !m.geometry.morphAttributes.position && m.children.length === 0) {
      const mat = m.material;
      const added = mat.transparent && mat.blending === THREE.AdditiveBlending && !mat.depthWrite;
      // things you can see through must be drawn far to near, one by one; added light has no order
      if ((!mat.transparent || added) && mat.type !== 'ShaderMaterial' && !mat.userData.live) out.push({ mesh: m, mat, family: familyOf(mat) });
    }
    for (const c of o.children) walk(c);
  };
  for (const r of roots) { r.updateWorldMatrix(true, true); walk(r); }
  return out;
}

type Asleep = THREE.Object3D & { userData: { live?: boolean } };
/**
 * Nothing in here moves, so nobody needs to work out where it is again, frame
 * after frame; and branches with nothing left to draw are passed over. Only
 * what is marked live is still followed.
 */
export function rest(root: THREE.Object3D): () => void {
  const live: THREE.Object3D[] = [];
  const shut: THREE.Object3D[] = [];
  const busy = (o: Asleep): boolean => {
    if (o.userData.live) { live.push(o); return true; }
    const d = o as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isLight?: boolean };
    let any = o.visible && !!(d.isMesh || d.isPoints || d.isLine || d.isSprite || d.isLight);
    for (const c of o.children) any = busy(c) || any;
    if (!any && o.visible && o !== root) { o.visible = false; shut.push(o); }
    return any;
  };
  root.updateWorldMatrix(true, true);
  busy(root);
  root.updateMatrixWorld = () => { for (const o of live) o.updateMatrixWorld(); };
  return () => { delete (root as { updateMatrixWorld?: unknown }).updateMatrixWorld; for (const o of shut) o.visible = true; };
}

const sizeOf = (m: THREE.Mesh) => (m.geometry.boundingSphere?.radius ?? 0) * m.matrixWorld.getMaxScaleOnAxis();

/** Joins everything still under these groups. The originals are hidden, not removed: they can still be tapped. */
export function joinStill(roots: Iterable<THREE.Object3D>): Joined {
  const items = gather(roots);
  const sets = new Map<string, Item[]>();
  const c = new THREE.Vector3();
  for (const it of items) {
    const g = it.mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    c.copy((g.boundingSphere as THREE.Sphere).center).applyMatrix4(it.mesh.matrixWorld);
    const key = `${it.family ?? it.mat.uuid}|${c.z < WING_Z ? 0 : 1}|${it.mesh.renderOrder}|${it.mesh.userData.noBake ? 1 : 0}`;
    const list = sets.get(key);
    if (list) list.push(it); else sets.set(key, [it]);
  }
  const mats = new Map<string, THREE.Material>();
  const meshes: THREE.Mesh[] = []; const taken: THREE.Mesh[] = [];
  for (const list of sets.values()) {
    // small things first, walls and ceilings last: what is hidden behind furniture is then never worked out
    list.sort((a, b) => sizeOf(a.mesh) - sizeOf(b.mesh));
    const { family, mat, mesh } = list[0];
    // one alone with its own material gains nothing
    if (!family && list.length === 1) continue;
    let use = mat;
    if (family) { use = mats.get(family) ?? sharedMaterial(family); mats.set(family, use); }
    const m = new THREE.Mesh(joinShapes(list, !family), use);
    m.renderOrder = mesh.renderOrder;
    m.userData.noBake = mesh.userData.noBake;
    m.matrixAutoUpdate = false;
    meshes.push(m);
    for (const it of list) taken.push(it.mesh);
  }
  for (const m of taken) { m.visible = false; m.userData.joined = true; }
  return {
    meshes, taken,
    dispose: () => { for (const m of meshes) m.geometry.dispose(); for (const m of mats.values()) m.dispose(); for (const m of taken) { m.visible = true; m.userData.joined = false; } },
  };
}

/** A figure made of stiff parts (the robot DJ), joined into one shape per material. Each part keeps following whatever it hangs from. */
export function joinFigure(root: THREE.Object3D): THREE.SkinnedMesh[] {
  root.updateWorldMatrix(true, true);
  const sets = new Map<string, Item[]>();
  const joints = new Map<THREE.Object3D, number>();
  root.traverse((o) => {
    const m = o as THREE.Mesh & { isSkinnedMesh?: boolean };
    if (!m.isMesh || m.isSkinnedMesh || !m.visible || Array.isArray(m.material) || !m.parent || m.children.length) return;
    if (!joints.has(m.parent)) joints.set(m.parent, joints.size);
    const family = familyOf(m.material);
    const key = family ?? m.material.uuid;
    const list = sets.get(key) ?? [];
    list.push({ mesh: m, mat: m.material, family });
    sets.set(key, list);
  });
  const bones = [...joints.keys()] as THREE.Bone[];
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert()));
  const out: THREE.SkinnedMesh[] = [];
  for (const list of sets.values()) {
    const { family, mat } = list[0];
    const m = new THREE.SkinnedMesh(joinShapes(list, !family, joints), family ? sharedMaterial(family) : mat);
    m.frustumCulled = false;
    m.bind(skeleton, new THREE.Matrix4());
    out.push(m);
  }
  for (const list of sets.values()) for (const it of list) { it.mesh.visible = false; it.mesh.userData.joined = true; }
  root.add(...out);
  return out;
}
