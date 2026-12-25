// A real smile, with teeth. The characters came with their mouths shut and no
// way to move them, so it is worked out from each face: where the lips meet is
// read from the shape of the face itself. Then, the way a face does it, the
// lips part, their corners go up, out and back, the cheeks lift and the lower
// lids rise a little; and a proper row of teeth sits behind the lips.

import * as THREE from 'three';

const MM = 0.001;
/** The mouth of one face, in metres above the base of the head (x is from the middle). */
export interface Mouth { y: number; z: number; /** Half the width of the lips. */ w: number; nose: number; /** 1 for a head of ordinary size. */ k: number; /** How far back the line between the lips is, from the middle outward (every 3 mm). */ back: number[] }
type P3 = readonly [number, number, number];

/** Finds the line between the lips, or null when this face has none (a painted cartoon mouth). */
export function findMouth(pts: ReadonlyArray<P3>, h: number, known?: number): Mouth | null {
  const k = h / 0.225; const front = pts.filter((p) => p[2] > 0 || pts.length < 50); if (!front.length) return null;
  const near = (x: number, half: number) => front.filter((p) => Math.abs(p[0] - x) < half);
  const outline = (list: P3[], y0: number, y1: number) => { let z = -9; for (const p of list) if (p[1] >= y0 && p[1] <= y1 && p[2] > z) z = p[2]; return z; };
  const mid = near(0, 6.5 * MM);
  // the tip of the nose: the furthest point that stands out from what is above and below it (not the peak of a cap)
  let nose = 0; let tip = -9;
  for (let y = 0.034; y < 0.1; y += 0.002) {
    const z = outline(mid, y - MM, y + MM);
    if (z > tip && z - Math.max(outline(mid, y + 8 * MM, y + 13 * MM), outline(mid, y - 13 * MM, y - 8 * MM)) > 1.5 * MM) { tip = z; nose = y; }
  }
  if (!nose) return null;
  const dip = (list: P3[], y: number, reach: number) => Math.min(outline(list, y + 1.5 * MM, y + reach), outline(list, y - reach, y - 1.5 * MM)) - outline(list, y - 0.45 * MM, y + 0.45 * MM);
  // the lips fold in where they meet, so points pile up there
  const crowd = (y: number) => near(0, 4 * MM).filter((p) => Math.abs(p[1] - y) < 0.9 * MM && p[2] > tip - 0.045).length;
  let best = 0.8 * MM; let at: P3 | null = null;
  for (const p of near(0, 4 * MM)) {
    if (p[1] > nose - 0.026 * k || p[1] < nose - 0.054 * k || p[1] < -0.02) continue;
    const d = dip(mid, p[1], 9 * MM);
    if (d > best && d < 7 * MM * k && p[2] >= outline(mid, p[1] - 0.45 * MM, p[1] + 0.45 * MM) - 2.5 * MM && crowd(p[1]) > 2) { best = d; at = p; }
  }
  if (known !== undefined) at = [0, known, outline(mid, known - 0.45 * MM, known + 0.45 * MM)];
  if (!at) return null;
  const y = at[1]; const back: number[] = []; let w = 0;
  for (let i = 0; i < 13; i++) {
    const x = i * 3 * MM; const list = front.filter((p) => Math.abs(Math.abs(p[0]) - x) < 2.6 * MM);
    let d = -9; let z = back[i - 1] ?? at[2];
    for (const p of list) if (Math.abs(p[1] - y) < 3.5 * MM) { const e = dip(list, p[1], 7 * MM); if (e > d && e < 7.5 * MM * k) { d = e; z = outline(list, p[1] - 0.7 * MM, p[1] + 0.7 * MM); } }
    if (d > 0.7 * MM && w >= x - 6.5 * MM) w = x;
    back.push(Math.min(z, back[i - 1] ?? z));
  }
  return { y, z: at[2], w: Math.min(0.030, Math.max(0.021, w)) , nose, k, back };
}
const backAt = (m: Mouth, x: number) => { const i = Math.min(m.back.length - 1.001, Math.abs(x) / (3 * MM)); const a = Math.floor(i); return m.back[a] + (m.back[a + 1] - m.back[a]) * (i - a); };

const bell = (v: number, w: number) => Math.exp(-(v * v) / (w * w));
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The parted lips: how far the edge of the upper and of the lower lip moves, `t` of the way to the corner. */
const upperLip = (t: number) => (2.6 + 3.0 * t * t) * MM;
const lowerLip = (t: number) => (-4.1 + 9.7 * Math.pow(t, 2.3)) * MM;

/** How far a point of the face moves in a full smile. `up`: it belongs to the upper lip (or above). */
export function smileAt(x: number, y: number, z: number, up: boolean, m: Mouth): [number, number, number] {
  const ax = Math.abs(x); const s = x < 0 ? -1 : 1; const dy = y - m.y; const { k, w } = m;
  if (z < m.z - 0.060 * k) return [0, 0, 0];
  // what lies inside the mouth stays where it is
  const inside = ease(3.5 * MM, 8 * MM, backAt(m, x) - z) * bell(dy, 16 * MM);
  const t = Math.min(1, ax / w); const past = ax > w ? bell(ax - w, 15 * MM * k) : 1;
  const d = Math.abs(dy); const reach = (up ? 1 - ease(0, 20 * MM * k, d) : 1 - ease(0, 27 * MM * k, d));
  const lips = (up ? upperLip(t) : lowerLip(t)) * k * past * reach;
  const wide = 5.6 * MM * k * ease(0, 1, t * 0.95 + 0.05) * past * bell(dy, 17 * MM * k);
  const cheek = bell(ax - 0.040 * k, 0.017 * k) * bell(dy - 0.030 * k, 0.019 * k);
  const lid = bell(ax - 0.031 * k, 0.016 * k) * bell(y - (m.nose + 0.030 * k), 0.007 * k);
  const f = 1 - inside;
  return [
    s * f * (wide + 0.8 * MM * k * cheek),
    f * (lips + 3.4 * MM * k * cheek + 1.5 * MM * k * lid),
    f * (-3.6 * MM * k * t * t * past * bell(dy, 13 * MM * k) - 1.0 * MM * k * reach * (1 - t) + 3.6 * MM * k * cheek),
  ];
}

/** How far a point moves in a kiss: the lips draw together, fuller, and come forward. */
export function kissAt(x: number, y: number, z: number, up: boolean, m: Mouth): [number, number, number] {
  const { k, w } = m; const ax = Math.abs(x); const dy = y - m.y;
  if (z < m.z - 0.045 * k) return [0, 0, 0];
  const f = 1 - ease(3.5 * MM, 8 * MM, backAt(m, x) - z);
  const lips = bell(dy, 13 * MM * k) * (ax < w ? 1 : bell(ax - w, 13 * MM * k));
  const t = Math.min(1, ax / w); const cheek = bell(ax - 0.040 * k, 0.014 * k) * bell(dy - 0.004 * k, 0.020 * k);
  return [
    -x * 0.40 * lips * f,
    f * lips * (up ? 1 : -1) * 1.5 * MM * k * (1 - t) * bell(Math.abs(dy) - 6 * MM * k, 6 * MM * k),
    f * ((5.2 * (1 - t * t) + 3.2 * t) * MM * k * lips - 2.2 * MM * k * cheek),
  ];
}

/** The teeth, from the middle outward: width and height in millimetres. */
const TEETH: ReadonlyArray<readonly [number, number]> = [[8.3, 9.6], [6.5, 8.4], [7.3, 9.2], [6.6, 7.8], [6.4, 7.2]];
/** A row of upper teeth on their arch, and the dark behind them. Metres, in the head's own space. */
function teeth(m: Mouth): THREE.BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const col: number[] = []; const idx: number[] = [];
  const u = MM * m.k; const span = (m.w + 0.5 * MM) / (27 * u);
  const arch = (x: number) => { const a = Math.abs(x); return Math.max(backAt(m, a) - m.z, -a * a * 21) - a * a * 6; };
  const grid = (nx: number, ny: number, at: (i: number, j: number) => { p: number[]; n: number[]; c: number[] }) => {
    const first = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = at(i / nx, j / ny); pos.push(...v.p); nor.push(...v.n); col.push(...v.c); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = first + j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  };
  const row = () => { for (const s of [-1, 1]) {
    let edge = 0.12 * u;
    for (const [tw, th] of TEETH) {
      const W = tw * u * span; const H = th * u; const x0 = edge; edge += W + 0.02 * u;
      grid(6, 6, (i, j) => {
        const e = i * 2 - 1; const g = j; // j: 0 at the biting edge, 1 at the gum
        // rounded corners at the edge, a little narrower toward the gum
        const wide = (1 - 0.03 * (1 - ease(0, 0.4, g))) * (1 - 0.07 * g);
        const x = s * (x0 + W / 2) + (e * W * wide) / 2; const curve = 7 * u * (x / (26 * u)) ** 2;
        const round = 0.9 * u * Math.pow(Math.abs(e), 4) * (1 - ease(0, 0.35, g));
        const y = m.y - 2.9 * u + curve + g * H + round;
        const bulge = (1 - Math.pow(Math.abs(e), 2.6)) * 1.1 * u * (0.65 + 0.35 * Math.sin(Math.min(1, g * 1.6) * 1.57));
        const z = m.z + arch(x) + 2.0 * u + bulge;
        const nx = e * 0.16 + (x / (26 * u)) * 0.12; const ny = (g - 0.45) * 0.35; const n = Math.hypot(nx, ny, 1);
        // the lips shade them: brightest in front, darker to the sides and up under the lip
        const dim = (1 - 0.62 * ease(10 * u, 25 * u, Math.abs(x))) * (1 - 0.45 * ease(0.45, 1, g)) * (1 - 0.34 * Math.pow(Math.abs(e), 7));
        return { p: [x, y, z], n: [nx / n, ny / n, 1 / n], c: [dim, dim * (0.985 - 0.03 * g), dim * (0.95 - 0.06 * g)] };
      });
    }
  } };
  // they face forward, so light from behind the head never reaches them
  row();
  grid(14, 4, (i, j) => { const x = (i * 2 - 1) * (m.w + 1.5 * MM); const curve = 8.5 * u * (x / (27 * u)) ** 2; return { p: [x, m.y - 6.5 * u + curve + j * 11 * u * (1 - 0.8 * (x / (m.w + 2 * MM)) ** 2), m.z + arch(x) + 0.05 * u], n: [0, 0, 1], c: [0.045, 0.012, 0.012] }; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
let enamel: THREE.MeshStandardMaterial | null = null;
function toothMaterial() { return (enamel ??= new THREE.MeshStandardMaterial({ color: '#ddd6ca', vertexColors: true, roughness: 0.32, metalness: 0, envMapIntensity: 0.5 })); }

/** Remy's mouth is modelled inside too, which hides the line between his lips: measured by hand. */
const KNOWN: Record<string, number> = { Body: 0.0108 };
interface Lesson { face: THREE.BufferGeometry; teeth: THREE.BufferGeometry; /** From metres in the head's space to the head bone. */ place: THREE.Matrix4 }
/** Gives a face mesh its smile (worked out once per face, then shared). Null when it cannot smile; else its teeth, to show and hide. */
export function teachSmile(model: THREE.Object3D, mesh: THREE.SkinnedMesh): { teeth: THREE.Mesh } | null {
  const g = mesh.geometry; let known = g.userData.smiling as Lesson | null | undefined;
  const head = (model.getObjectByName('Head') ?? model.getObjectByName('mixamorigHead')) as THREE.Bone | undefined;
  const i = head ? mesh.skeleton.bones.indexOf(head) : -1;
  if (known === null || !head || i < 0) return null;
  if (!known) { known = learn(mesh, i); g.userData.smiling = known; if (!known) return null; }
  mesh.geometry = known.face;
  mesh.updateMorphTargets();
  const t = new THREE.Mesh(known.teeth, toothMaterial());
  t.name = 'Teeth'; t.matrixAutoUpdate = false; t.matrix.copy(known.place); t.visible = false; t.frustumCulled = false;
  head.add(t);
  return { teeth: t };
}
function learn(mesh: THREE.SkinnedMesh, bone: number): Lesson | null {
  const g = mesh.geometry; const pos = g.getAttribute('position'); const nor = g.getAttribute('normal');
  // in the pose it was made in, whatever it is doing now
  const inBind = mesh.bindMatrix; const toGeo = new THREE.Matrix4().copy(inBind).invert();
  const base = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(mesh.skeleton.boneInverses[bone]).invert());
  const v = new THREE.Vector3(); const raw: Array<[number, number, number]> = []; const at: number[] = []; let top = -Infinity;
  for (let n = 0; n < pos.count; n++) { v.fromBufferAttribute(pos, n).applyMatrix4(inBind); raw.push([v.x, v.y, v.z]); top = Math.max(top, v.y); }
  const unit = top - base.y > 5 ? 0.01 : 1; // centimetres or metres
  const pts: Array<[number, number, number]> = [];
  raw.forEach(([x, y, z], n) => { if ((y - base.y) * unit > -0.05) { pts.push([(x - base.x) * unit, (y - base.y) * unit, (z - base.z) * unit]); at.push(n); } });
  const h = (top - base.y) * unit; const m = h > 0.29 ? null : findMouth(pts, Math.min(0.245, h), KNOWN[mesh.name]);
  if (process.env.NODE_ENV === 'development') console.info('hair smile', mesh.name, m && [m.y, m.w, m.nose].map((q) => (q * 1000).toFixed(1)).join(' '), h.toFixed(3));
  if (!m) return null;
  const out = new Float32Array(pos.count * 3); const kiss = new Float32Array(pos.count * 3); const turn = new THREE.Matrix3().setFromMatrix4(toGeo); const spin = new THREE.Matrix3().getNormalMatrix(inBind);
  pts.forEach(([x, y, z], n) => {
    // where the lips touch, the way a point faces tells which lip it is on
    let up = y > m.y;
    if (Math.abs(y - m.y) < 1.6 * MM) up = v.fromBufferAttribute(nor, at[n]).applyMatrix3(spin).y < 0;
    for (const [to, [dx, dy, dz]] of [[out, smileAt(x, y, z, up, m)], [kiss, kissAt(x, y, z, up, m)]] as const) {
      if (!dx && !dy && !dz) continue;
      v.set(dx / unit, dy / unit, dz / unit).applyMatrix3(turn);
      to[at[n] * 3] = v.x; to[at[n] * 3 + 1] = v.y; to[at[n] * 3 + 2] = v.z;
    }
  });
  // a copy that shares the same points: anyone else with this face is not disturbed
  const s = new THREE.BufferGeometry(); s.name = g.name;
  for (const [name, a] of Object.entries(g.attributes)) s.setAttribute(name, a);
  s.setIndex(g.index); for (const part of g.groups) s.addGroup(part.start, part.count, part.materialIndex);
  s.boundingBox = g.boundingBox; s.boundingSphere = g.boundingSphere;
  s.morphAttributes.position = [new THREE.BufferAttribute(out, 3), new THREE.BufferAttribute(kiss, 3)]; s.morphTargetsRelative = true;
  const place = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[bone]).multiply(new THREE.Matrix4().makeTranslation(base.x, base.y, base.z)).multiply(new THREE.Matrix4().makeScale(1 / unit, 1 / unit, 1 / unit));
  return { face: s, teeth: teeth(m), place };
}
