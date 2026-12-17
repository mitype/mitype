// Hair styles, hats, glasses and neckwear for a character in the lobby.
//
// Every piece is built from simple shapes and hung on the head or neck bone of
// a figure's own copy of the model, sized from the character's own head (the
// body mesh above the neck bone), so one set of pieces fits all ten characters.
// Built at the rest pose, before any animation plays.

import * as THREE from 'three';
import { BODY_MESH, CHARACTER_PARTS, type Look } from './avatarLook';

/** The head, measured in the model's own space (metres, y up, facing +z). */
interface Head {
  cx: number;
  cz: number;
  /** Half width and half depth. */
  hw: number;
  hd: number;
  /** Top of the head, the neck bone's height, and the head's height above that bone. */
  top: number;
  base: number;
  h: number;
  /** The face plane (tip of the nose is a little further). */
  front: number;
  eyeY: number;
}

interface Neck {
  y: number;
  cx: number;
  cz: number;
  r: number;
  front: number;
}

const v3 = new THREE.Vector3();

function boneLocal(model: THREE.Object3D, name: string, out: THREE.Vector3): boolean {
  const bone = model.getObjectByName(name) ?? model.getObjectByName(`mixamorig${name}`);
  if (!bone) return false;
  bone.getWorldPosition(out);
  model.worldToLocal(out);
  return true;
}

/** Visits every vertex of the body in the model's space. */
function eachBodyVertex(model: THREE.Object3D, meshName: string, fn: (p: THREE.Vector3) => void) {
  const mesh = model.getObjectByName(meshName) as THREE.SkinnedMesh | undefined;
  if (!mesh?.isSkinnedMesh) return;
  // a figure that has not been drawn yet has no bone matrices: work them out so the vertices are where they will be seen
  mesh.skeleton.update();
  const pos = mesh.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    mesh.getVertexPosition(i, v3);
    v3.applyMatrix4(mesh.matrixWorld);
    model.worldToLocal(v3);
    fn(v3);
  }
}

export function measureHead(model: THREE.Object3D, meshName: string): Head | null {
  const base = new THREE.Vector3();
  if (!boneLocal(model, 'Head', base)) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
  const floor = base.y - 0.005;
  eachBodyVertex(model, meshName, (p) => {
    if (p.y < floor) return;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    maxY = Math.max(maxY, p.y);
  });
  const h = maxY - base.y;
  if (!(h > 0.1 && h < 0.5) || !(maxX > minX)) return null;
  return {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    hw: (maxX - minX) / 2,
    hd: (maxZ - minZ) / 2,
    top: maxY,
    base: base.y,
    h,
    front: maxZ - (maxZ - minZ) * 0.13,
    eyeY: maxY - h * 0.58,
  };
}

export function measureNeck(model: THREE.Object3D, meshName: string): Neck | null {
  const n = new THREE.Vector3();
  if (!boneLocal(model, 'Neck', n)) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  eachBodyVertex(model, meshName, (p) => {
    if (Math.abs(p.y - n.y) > 0.02 || Math.abs(p.x) > 0.11) return;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  });
  if (!(maxX > minX)) return null;
  // a low neckline shows collar bones as well as the neck: never wider than a neck
  return { y: n.y, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, r: Math.min(0.062, (maxX - minX) / 2), front: Math.min(maxZ, n.y > 0 ? maxZ : maxZ) };
}

// --- materials ---------------------------------------------------------------

const solid = (color: string, rough = 0.6, metal = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 0.5 });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.frustumCulled = false;
  return m;
}

/** A sphere with a bumpy surface, for fluffy hair. Deterministic, so everyone sees the same shape. */
function fluffy(radius: number, thetaLength = Math.PI, seed = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(radius, 28, 20, 0, Math.PI * 2, 0, thetaLength);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 90 + seed) * Math.sin(y * 85 + seed * 2) * Math.sin(z * 95 + seed * 3);
    const k = 1 + n * 0.045;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// --- hair styles ---------------------------------------------------------------

function hairPiece(look: Look, hd: Head, hairHex: string, g: THREE.Group) {
  const mat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.85, metalness: 0, envMapIntensity: 0.15 });
  const { cx, cz, hw, hd: d, top, h } = hd;
  if (look.style === 'afro') {
    const m = mesh(fluffy(1, Math.PI * 0.54, 1), mat, cx, top - h * 0.42, cz - d * 0.1);
    m.scale.set(hw * 1.5, h * 0.78, d * 1.32);
    g.add(m);
  } else if (look.style === 'puffs') {
    for (const s of [-1, 1]) {
      const m = mesh(fluffy(1, Math.PI, 2 + s), mat, cx + s * hw * 0.78, top + h * 0.02, cz - d * 0.2);
      m.scale.setScalar(hw * 0.5);
      g.add(m);
    }
  } else if (look.style === 'bun') {
    const m = mesh(fluffy(1, Math.PI, 5), mat, cx, top + h * 0.1, cz - d * 0.45);
    m.scale.setScalar(hw * 0.52);
    g.add(m);
  } else if (look.style === 'ponytail') {
    // from a knot at the back of the head, sweeping down and back
    const len = h * 1.8;
    const a = 0.5;
    const kx = cx, ky = top - h * 0.3, kz = cz - d * 0.95;
    const tail = mesh(new THREE.CylinderGeometry(hw * 0.26, hw * 0.07, len, 14, 1), mat);
    tail.rotation.x = a;
    tail.position.set(kx, ky - (len / 2) * Math.cos(a), kz - (len / 2) * Math.sin(a));
    const knot = mesh(new THREE.SphereGeometry(hw * 0.27, 14, 10), mat, kx, ky, kz);
    g.add(tail, knot);
  } else if (look.style === 'braids') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.1; // spread round the back of the head
      const len = h * 2.1;
      const b = mesh(new THREE.CylinderGeometry(hw * 0.075, hw * 0.045, len, 8, 1), mat);
      b.position.set(cx + Math.sin(a) * hw * 0.95, top - h * 0.42 - len * 0.45, cz - Math.cos(a) * d * 0.9);
      g.add(b);
    }
  }
}

// --- hats ----------------------------------------------------------------------

function hatPiece(look: Look, hd: Head, accent: string | undefined, g: THREE.Group) {
  const { cx, cz, hw, hd: d, top, h } = hd;
  const hat = look.hat;
  const col = (fallback: string) => accent ?? fallback;
  const dome = (k: number, up: number) => {
    // upper half of a sphere, a little bigger than the head
    const m = mesh(new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), solid(col('#2b2b33'), 0.85));
    m.scale.set(hw * k, h * up, d * k);
    return m;
  };
  if (hat === 'beanie') {
    const eq = top - h * 0.46;
    const m = dome(1.14, 0.62);
    m.position.set(cx, eq, cz);
    const cuff = mesh(new THREE.TorusGeometry(1, 0.06, 10, 32), solid(col('#2b2b33'), 0.95));
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(hw * 1.14, d * 1.14, hw * 1.14 * 0.55);
    cuff.position.set(cx, eq, cz);
    const pom = mesh(new THREE.SphereGeometry(hw * 0.22, 14, 10), solid('#f2f0ea', 0.95), cx, eq + h * 0.62, cz);
    g.add(m, cuff, pom);
  } else if (hat === 'cap') {
    const eq = top - h * 0.42;
    const m = dome(1.1, 0.6);
    m.position.set(cx, eq, cz);
    const brimMat = solid(col('#2b2b33'), 0.7);
    brimMat.side = THREE.DoubleSide;
    // a half disc lying flat and pointing forward
    const brim = mesh(new THREE.CircleGeometry(1, 24, Math.PI, Math.PI), brimMat);
    brim.rotation.x = -Math.PI / 2 + 0.1;
    brim.scale.set(hw * 1.0, d * 1.0, 1);
    brim.position.set(cx, eq + h * 0.04, cz + d * 0.7);
    g.add(m, brim);
  } else if (hat === 'bucket') {
    const eq = top - h * 0.5;
    const crown = mesh(new THREE.CylinderGeometry(0.86, 1, h * 0.58, 28, 1), solid(col('#d9c2a0'), 0.9));
    crown.scale.set(hw * 1.12, 1, d * 1.12);
    crown.position.set(cx, eq + h * 0.27, cz);
    const top2 = mesh(new THREE.CircleGeometry(1, 28), solid(col('#d9c2a0'), 0.9));
    top2.rotation.x = -Math.PI / 2;
    top2.scale.set(hw * 0.95, d * 0.95, 1);
    top2.position.set(cx, eq + h * 0.56, cz);
    const brim = mesh(new THREE.CylinderGeometry(1, 1, 0.012, 28, 1), solid(col('#d9c2a0'), 0.9));
    brim.scale.set(hw * 1.6, 1, d * 1.6);
    brim.position.set(cx, eq - h * 0.01, cz);
    brim.rotation.x = -0.06;
    g.add(crown, top2, brim);
  } else if (hat === 'tophat') {
    const eq = top - h * 0.46;
    const crown = mesh(new THREE.CylinderGeometry(0.78, 0.82, h * 0.95, 28, 1), solid(col('#15151a'), 0.5));
    crown.scale.set(hw * 1.08, 1, d * 1.08);
    crown.position.set(cx, eq + h * 0.47, cz);
    const brim = mesh(new THREE.CylinderGeometry(1, 1, 0.012, 28, 1), solid(col('#15151a'), 0.5));
    brim.scale.set(hw * 1.45, 1, d * 1.45);
    brim.position.set(cx, eq - h * 0.02, cz);
    const band = mesh(new THREE.CylinderGeometry(0.815, 0.82, h * 0.16, 28, 1), solid('#c8283f', 0.6));
    band.scale.set(hw * 1.055, 1, d * 1.055);
    band.position.set(cx, eq + h * 0.12, cz);
    g.add(crown, brim, band);
  } else if (hat === 'headband') {
    const m = mesh(new THREE.TorusGeometry(1, 0.045, 10, 36), solid(col('#c8283f'), 0.8));
    m.rotation.x = Math.PI / 2;
    m.scale.set(hw * 1.04, d * 1.04, hw * 1.04 * 0.9);
    m.position.set(cx, top - h * 0.4, cz);
    m.rotation.x = Math.PI / 2 + 0.2;
    g.add(m);
  } else if (hat === 'headphones') {
    const dark = solid('#15151a', 0.4, 0.3);
    const cupMat = solid(col('#ff2e8f'), 0.45, 0.1);
    const band = mesh(new THREE.TorusGeometry(1, 0.045, 10, 32, Math.PI), dark);
    band.scale.set(hw * 1.2, h * 0.78, hw * 1.2 * 0.5);
    band.position.set(cx, top - h * 0.65, cz);
    g.add(band);
    for (const s of [-1, 1]) {
      const cup = mesh(new THREE.CylinderGeometry(h * 0.27, h * 0.27, h * 0.16, 20), cupMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(cx + s * (hw * 1.13), top - h * 0.65, cz);
      const pad = mesh(new THREE.CylinderGeometry(h * 0.23, h * 0.23, h * 0.07, 20), dark);
      pad.rotation.z = Math.PI / 2;
      pad.position.set(cx + s * (hw * 1.13 - h * 0.1), top - h * 0.65, cz);
      g.add(cup, pad);
    }
  } else if (hat === 'crown') {
    const gold = solid(col('#f2c641'), 0.3, 0.8);
    const eq = top - h * 0.34;
    const ringMat = solid(col('#f2c641'), 0.3, 0.8);
    ringMat.side = THREE.DoubleSide;
    const ring = mesh(new THREE.CylinderGeometry(1, 0.96, h * 0.2, 28, 1, true), ringMat);
    ring.scale.set(hw * 0.98, 1, d * 0.98);
    ring.position.set(cx, eq, cz);
    g.add(ring);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = mesh(new THREE.ConeGeometry(hw * 0.14, h * 0.3, 4), gold);
      spike.position.set(cx + Math.sin(a) * hw * 0.95, eq + h * 0.24, cz + Math.cos(a) * d * 0.95);
      const gem = mesh(new THREE.SphereGeometry(hw * 0.05, 8, 6), solid('#ff2e8f', 0.2, 0.2), cx + Math.sin(a) * hw * 0.97, eq + h * 0.02, cz + Math.cos(a) * d * 0.97);
      g.add(spike, gem);
    }
  } else if (hat === 'ears') {
    const m = solid(col('#2b2b33'), 0.85);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(hw * 0.36, h * 0.5, 4), m);
      ear.position.set(cx + s * hw * 0.62, top + h * 0.12, cz - d * 0.1);
      ear.rotation.z = -s * 0.28;
      ear.rotation.y = Math.PI / 4;
      const inner = mesh(new THREE.ConeGeometry(hw * 0.22, h * 0.34, 4), solid('#ff9ec4', 0.8));
      inner.position.set(ear.position.x, ear.position.y - h * 0.04, ear.position.z + d * 0.07);
      inner.rotation.copy(ear.rotation);
      g.add(ear, inner);
    }
    const band = mesh(new THREE.TorusGeometry(1, 0.04, 8, 32), m);
    band.rotation.x = Math.PI / 2 + 0.2;
    band.scale.set(hw * 1.02, d * 1.02, hw * 1.02 * 0.9);
    band.position.set(cx, top - h * 0.38, cz);
    g.add(band);
  } else if (hat === 'santa') {
    const red = solid(col('#c8283f'), 0.9);
    const white = solid('#f7f5ee', 0.98);
    const eq = top - h * 0.46;
    const cone = mesh(new THREE.ConeGeometry(1, h * 1.3, 24, 1), red);
    cone.scale.set(hw * 1.08, 1, d * 1.08);
    cone.position.set(cx, eq + h * 0.6, cz - d * 0.12);
    cone.rotation.x = -0.35;
    const trim = mesh(new THREE.TorusGeometry(1, 0.09, 12, 32), white);
    trim.rotation.x = Math.PI / 2;
    trim.scale.set(hw * 1.08, d * 1.08, hw * 1.08 * 0.6);
    trim.position.set(cx, eq, cz);
    const pom = mesh(new THREE.SphereGeometry(hw * 0.24, 14, 10), white, cx, eq + h * 0.95, cz - d * 0.78);
    g.add(cone, trim, pom);
  }
}

// --- glasses ---------------------------------------------------------------------

function glassesPiece(look: Look, hd: Head, g: THREE.Group) {
  const { cx, hw, front, eyeY, h, cz, hd: d } = hd;
  const kind = look.glasses;
  if (!kind) return;
  const dark = kind === 'shades' || kind === 'wayfarer';
  const frameMat = solid(dark ? '#0c0c10' : '#2a2a30', 0.35, 0.3);
  const lensMat = new THREE.MeshStandardMaterial({
    color: dark ? '#0a0a10' : '#cfe8ff', roughness: 0.15, metalness: 0.1, transparent: true,
    opacity: dark ? 0.9 : 0.22, side: THREE.DoubleSide, depthWrite: false,
  });
  const z = front - 0.004;
  const lx = hw * 0.46;
  const t = 0.0065;
  for (const s of [-1, 1]) {
    if (kind === 'round' || kind === 'shades') {
      const r = hw * (kind === 'round' ? 0.3 : 0.34);
      const ring = mesh(new THREE.TorusGeometry(r, t, 8, 28), frameMat, cx + s * lx, eyeY, z);
      const lens = mesh(new THREE.CircleGeometry(r, 24), lensMat, cx + s * lx, eyeY, z);
      g.add(ring, lens);
    } else {
      const w = hw * 0.62;
      const hh = h * (kind === 'wayfarer' ? 0.17 : 0.2);
      const thick = kind === 'wayfarer' ? 0.011 : 0.007;
      const lens = mesh(new THREE.PlaneGeometry(w, hh), lensMat, cx + s * lx, eyeY, z);
      g.add(lens);
      const bars: Array<[number, number, number, number]> = [
        [0, hh / 2, w + thick, thick], [0, -hh / 2, w + thick, thick], [-w / 2, 0, thick, hh], [w / 2, 0, thick, hh],
      ];
      for (const [bx, by, bw, bh] of bars) g.add(mesh(new THREE.BoxGeometry(bw, bh, 0.008), frameMat, cx + s * lx + bx, eyeY + by, z));
    }
    // arm back to the ear
    const armLen = Math.max(0.05, front - (cz - d * 0.2));
    const arm = mesh(new THREE.BoxGeometry(0.005, 0.006, armLen), frameMat, cx + s * (lx + hw * 0.4), eyeY, z - armLen / 2);
    g.add(arm);
  }
  g.add(mesh(new THREE.BoxGeometry(lx * 2 - hw * 0.5, 0.006, 0.006), frameMat, cx, eyeY + h * 0.03, z));
}

// --- neckwear --------------------------------------------------------------------

function neckPiece(look: Look, nk: Neck, accent: string | undefined, g: THREE.Group) {
  const { cx, cz, r, y, front } = nk;
  if (look.neck === 'chain') {
    const gold = solid(accent ?? '#e2b84a', 0.25, 0.9);
    const ring = mesh(new THREE.TorusGeometry(1, 0.0055, 8, 40), gold);
    ring.rotation.x = Math.PI / 2 - 0.45;
    ring.scale.set(r * 1.5, r * 1.6, 1);
    ring.position.set(cx, y - 0.05, cz + r * 0.1);
    const pend = mesh(new THREE.SphereGeometry(0.014, 12, 8), gold, cx, y - 0.14, front + 0.05);
    g.add(ring, pend);
  } else if (look.neck === 'pearls') {
    const pearl = solid(accent ?? '#f4efe6', 0.2, 0.1);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const sph = mesh(new THREE.SphereGeometry(0.0085, 10, 8), pearl);
      const rr = r * 1.4;
      sph.position.set(cx + Math.sin(a) * rr, y - 0.045 - Math.max(0, Math.cos(a)) * 0.05, cz + Math.cos(a) * rr * 1.1 + r * 0.1);
      g.add(sph);
    }
  } else if (look.neck === 'scarf') {
    const cloth = solid(accent ?? '#c8283f', 0.95);
    const wrap = mesh(new THREE.TorusGeometry(1, 0.026, 12, 36), cloth);
    wrap.rotation.x = Math.PI / 2;
    wrap.scale.set(r * 1.42, r * 1.5, 1);
    wrap.position.set(cx, y - 0.025, cz + r * 0.1);
    const tail = mesh(new THREE.BoxGeometry(0.075, 0.2, 0.018), cloth, cx + r * 0.5, y - 0.14, front + 0.035);
    tail.rotation.z = 0.08;
    g.add(wrap, tail);
  } else if (look.neck === 'bowtie') {
    const cloth = solid(accent ?? '#15151a', 0.6);
    for (const s of [-1, 1]) {
      const wing = mesh(new THREE.ConeGeometry(0.03, 0.045, 12), cloth, cx + s * 0.03, y - 0.065, front + 0.015);
      wing.rotation.z = s * Math.PI / 2;
      g.add(wing);
    }
    g.add(mesh(new THREE.SphereGeometry(0.012, 10, 8), cloth, cx, y - 0.065, front + 0.017));
  }
}

// --- putting it on ---------------------------------------------------------------

/** Hangs a group (built in model space) on a bone, keeping its place. */
function hang(model: THREE.Object3D, bone: THREE.Object3D, group: THREE.Group) {
  model.updateMatrixWorld(true);
  const toBone = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(model.matrixWorld);
  toBone.decompose(group.position, group.quaternion, group.scale);
  bone.add(group);
}

/**
 * Frees the graphics memory of what this file added to a figure. The pieces
 * stay on the figure (React may stop and start a figure again in development;
 * three uploads them again if they are drawn after this).
 */
export function disposeGear(roots: readonly THREE.Object3D[]) {
  for (const root of roots) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[];
      for (const x of Array.isArray(mat) ? mat : [mat]) x.dispose();
    });
  }
}

/**
 * Adds the look's hair style, hat, glasses and neckwear to a figure's own
 * copy of the model. `hairHex` is the colour of the hair now (the chosen
 * colour, or the character's own). Returns what it added, to remove later.
 */
export function addLookGear(model: THREE.Object3D, look: Look, hairHex: string): THREE.Object3D[] {
  const wantsHead = look.style || look.hat || look.glasses;
  if (!wantsHead && !look.neck) return [];
  const parts = CHARACTER_PARTS[look.c];
  const bodyName = BODY_MESH[look.c];
  model.updateMatrixWorld(true);
  const added: THREE.Object3D[] = [];
  if (look.style === 'bald' && parts.hair) {
    const hair = model.getObjectByName(parts.hair);
    if (hair) hair.visible = false;
  }
  if (wantsHead) {
    const head = measureHead(model, bodyName);
    const bone = model.getObjectByName('Head') ?? model.getObjectByName('mixamorigHead');
    if (head && bone) {
      const g = new THREE.Group();
      g.name = 'LookHeadGear';
      if (look.style && look.style !== 'bald') hairPiece(look, head, hairHex, g);
      if (look.hat) hatPiece(look, head, look.accent, g);
      if (look.glasses) glassesPiece(look, head, g);
      hang(model, bone, g);
      added.push(g);
    }
  }
  if (look.neck) {
    const nk = measureNeck(model, bodyName);
    const bone = model.getObjectByName('Neck') ?? model.getObjectByName('mixamorigNeck');
    if (nk && bone) {
      const g = new THREE.Group();
      g.name = 'LookNeckGear';
      neckPiece(look, nk, look.accent, g);
      hang(model, bone, g);
      added.push(g);
    }
  }
  return added;
}
