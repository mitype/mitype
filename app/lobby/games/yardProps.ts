// The things that are thrown on the terrace, and the cans that are cleared.
//
// They are drawn like the rest of the garden: plain surfaces whose colours are
// worked out from the lamps around them (gardenBake.ts). As a bag flies under
// the string lights its colours are worked out again where it is, so it always
// belongs in the scene, and it adds no new kind of surface for the graphics
// card to prepare. Each game is one shape, so one thing to draw.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { C, finish, type LightField, type Rgb } from '../gardenBake';
import { BAG, BALL_RADIUS, SHOE } from './yardPhysics';

interface Part { geometry: THREE.BufferGeometry; color: THREE.Color; wrap?: number; /** Polished metal: catches the lights. */ shine?: number; shade?: (x: number, y: number, z: number) => number }
interface Thing { from: number; count: number; seen: string }

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const eye = new THREE.Vector3();
const light: Rgb = { r: 0, g: 0, b: 0 };
const col = new THREE.Color();

export class Props {
  readonly mesh: THREE.Mesh;
  private readonly things: Thing[] = [];
  private readonly p0: number[] = [];
  private readonly n0: number[] = [];
  private readonly c0: number[] = [];
  /** wrap and shine of each corner */
  private readonly s0: number[] = [];
  private readonly index: number[] = [];
  private pos!: THREE.BufferAttribute;
  private color!: THREE.BufferAttribute;

  constructor(private readonly field: LightField, material: THREE.Material) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.noBake = true;
  }

  /** Adds a thing made of parts; returns its number. */
  add(parts: Part[]): number {
    const from = this.p0.length / 3;
    for (const part of parts) {
      const at = this.p0.length / 3;
      const g = part.geometry;
      const p = g.getAttribute('position'); const nn = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        this.p0.push(p.getX(i), p.getY(i), p.getZ(i));
        this.n0.push(nn.getX(i), nn.getY(i), nn.getZ(i));
        const k = part.shade ? part.shade(p.getX(i), p.getY(i), p.getZ(i)) : 1;
        this.c0.push(part.color.r * k, part.color.g * k, part.color.b * k);
        this.s0.push(part.wrap ?? 0.2, part.shine ?? 0);
      }
      const ix = g.getIndex();
      if (ix) for (let i = 0; i < ix.count; i++) this.index.push(at + ix.getX(i));
      else for (let i = 0; i < p.count; i++) this.index.push(at + i);
      g.dispose();
    }
    this.things.push({ from, count: this.p0.length / 3 - from, seen: 'new' });
    return this.things.length - 1;
  }

  /** After the last add. */
  build(): this {
    this.pos = new THREE.BufferAttribute(new Float32Array(this.p0.length), 3).setUsage(THREE.DynamicDrawUsage);
    this.color = new THREE.BufferAttribute(new Float32Array(this.c0.length), 3).setUsage(THREE.DynamicDrawUsage);
    const g = this.mesh.geometry;
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.color);
    g.setIndex(this.index);
    return this;
  }

  /** Puts a thing somewhere, turned by `q`, and lights it there. Does nothing if it is there already. */
  place(i: number, x: number, y: number, z: number, q: THREE.Quaternion, camera?: THREE.Vector3) {
    const t = this.things[i];
    const seen = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)},${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)},${q.w.toFixed(3)}`;
    if (seen === t.seen) return;
    t.seen = seen;
    for (let k = t.from; k < t.from + t.count; k++) {
      v.fromArray(this.p0, k * 3).applyQuaternion(q); v.x += x; v.y += y; v.z += z;
      n.fromArray(this.n0, k * 3).applyQuaternion(q);
      this.field.at(v.x, v.y, v.z, n.x, n.y, n.z, this.s0[k * 2], light);
      const shine = this.s0[k * 2 + 1];
      finish(this.c0[k * 3] * light.r, this.c0[k * 3 + 1] * light.g, this.c0[k * 3 + 2] * light.b, col);
      if (shine > 0) {
        // what a polished curve shows: the dusk above, and a warm streak of lamp light
        if (camera) eye.copy(camera).sub(v).normalize(); else eye.set(0, 0.5, 0.86);
        const up = 2 * n.dot(eye) * n.y - eye.y;
        const warm = Math.pow(Math.max(0, up * 0.86 + 0.16), 9) * shine;
        const sky = Math.max(0, 0.35 + 0.65 * up) * shine;
        col.r += sky * 0.10 + warm * 1.0; col.g += sky * 0.12 + warm * 0.74; col.b += sky * 0.19 + warm * 0.46;
      }
      this.pos.setXYZ(k, v.x, v.y, v.z);
      this.color.setXYZ(k, col.r, col.g, col.b);
    }
    this.mark(t);
  }

  hide(i: number) {
    const t = this.things[i];
    if (t.seen === 'gone') return;
    t.seen = 'gone';
    for (let k = t.from; k < t.from + t.count; k++) this.pos.setXYZ(k, 0, -50, 0);
    this.mark(t);
  }

  private mark(t: Thing) {
    this.pos.addUpdateRange(t.from * 3, t.count * 3); this.pos.needsUpdate = true;
    this.color.addUpdateRange(t.from * 3, t.count * 3); this.color.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); }
}

// --- what they look like ------------------------------------------------------------

/** A moulded red can: a foot, a waist with two raised hoops, a rolled rim, cream inside, two grab handles. */
export function canParts(low: boolean, turn: number): Part[] {
  const outline = [
    [0.001, 0.02], [0.19, 0], [0.206, 0.012], [0.212, 0.05], [0.226, 0.215], [0.24, 0.225], [0.243, 0.25], [0.232, 0.262], [0.243, 0.41], [0.257, 0.42], [0.26, 0.445], [0.249, 0.457],
    [0.259, 0.6], [0.284, 0.61], [0.293, 0.63], [0.293, 0.655], [0.282, 0.672], [0.264, 0.668], [0.25, 0.6], [0.2, 0.06], [0.001, 0.05],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  const LIP = 17;
  // smooth plastic catches the lights in two soft streaks
  const gloss = (x: number, y: number, z: number) => {
    const a = Math.atan2(z, x);
    const near = (at: number, tight: number) => Math.exp(-Math.pow(Math.atan2(Math.sin(a - at), Math.cos(a - at)) / tight, 2));
    return (0.82 + 0.9 * near(0.9, 0.2) + 0.55 * near(-2.1, 0.34)) * (0.72 + 0.28 * Math.min(1, y / 0.25));
  };
  const red = C('#dc2f22', 1.35 * (0.95 + ((turn * 7) % 1) * 0.1));
  const parts: Part[] = [
    { geometry: new THREE.LatheGeometry(outline.slice(0, LIP + 1), low ? 22 : 48), color: red, wrap: 0.4, shade: gloss },
    { geometry: new THREE.LatheGeometry(outline.slice(LIP), low ? 18 : 30), color: C('#efe4d6', 0.62), wrap: 0.2, shade: (_x, y) => 0.16 + 0.84 * Math.max(0, y / 0.67) },
  ];
  for (const s of [0, Math.PI]) {
    const on = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z).rotateY(turn + s);
    parts.push({ geometry: on(new RoundedBoxGeometry(0.035, 0.03, 0.15, 2, 0.012), 0.315, 0.535, 0), color: red, wrap: 0.4 });
    for (const e of [-0.062, 0.062]) parts.push({ geometry: on(new RoundedBoxGeometry(0.07, 0.03, 0.026, 2, 0.01), 0.282, 0.538, e), color: red.clone().multiplyScalar(0.85), wrap: 0.4 });
  }
  return parts;
}

/** A leather ball with laced seams. */
export function ballParts(low: boolean): Part[] {
  const seam = (a: number, b: number) => new THREE.TorusGeometry(BALL_RADIUS + 0.0004, 0.0028, 5, low ? 26 : 44).rotateX(a).rotateY(b);
  const cream = C('#f3e9d6');
  return [
    { geometry: new THREE.SphereGeometry(BALL_RADIUS, low ? 20 : 32, low ? 14 : 22), color: cream, wrap: 0.35 },
    ...[[0.6, 0.3], [0.6, 1.87], [1.9, 1.0]].map(([a, b]) => ({ geometry: seam(a, b), color: C('#7a4a2c') })),
  ];
}

/** A canvas bag full of corn: plump in the middle, thin at the seams, a stitched edge and a woven face. */
export function bagParts(color: string, low: boolean): Part[] {
  const S = low ? 9 : 15; const h = BAG.half;
  const plump = (a: number, b: number) => {
    const e = Math.max(Math.abs(a), Math.abs(b));
    const lumps = 0.0022 * (Math.sin(a * 7.1 + b * 3.3) + Math.sin(b * 8.3 - a * 2.7));
    return (BAG.thick / 2) * Math.pow(Math.max(0, 1 - e ** 5), 0.42) * (0.82 + 0.18 * (1 - a * a) * (1 - b * b)) + lumps * (1 - e * e);
  };
  const face = (up: number) => {
    const g = new THREE.PlaneGeometry(2, 2, S, S).rotateX((-up * Math.PI) / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i); const b = p.getZ(i);
      // corners pulled in a little, sides bowed
      const pull = 1 - 0.05 * a * a * b * b;
      p.setXYZ(i, a * h * pull * (1 - 0.03 * (1 - b * b)), up * plump(a, b), b * h * pull * (1 - 0.03 * (1 - a * a)));
    }
    g.computeVertexNormals();
    return g;
  };
  const cloth = C(color, 1.5);
  const weave = (x: number, _y: number, z: number) => 0.93 + 0.07 * Math.sin(x * 900) * Math.sin(z * 900) - (Math.abs(Math.abs(x) - h * 0.86) < 0.004 || Math.abs(Math.abs(z) - h * 0.86) < 0.004 ? 0.22 : 0);
  return [
    { geometry: face(1), color: cloth, wrap: 0.3, shade: weave },
    { geometry: face(-1), color: cloth.clone().multiplyScalar(0.85), wrap: 0.3, shade: weave },
  ];
}

/** A forged pitching shoe: flat faced, with hooked tips and a bright worn edge. */
export function shoeParts(color: string, low: boolean): Part[] {
  const ring = (r: number, tube: number, from: number, to: number, seg: number) => new THREE.TorusGeometry(r, tube, low ? 6 : 9, seg, to - from).rotateZ(from);
  const g = ring(SHOE.a, SHOE.tube, -SHOE.gap, Math.PI + SHOE.gap, low ? 26 : 44);
  const flat = (o: THREE.BufferGeometry) => { o.scale(1, SHOE.stretch, 0.72); o.rotateX(-Math.PI / 2); return o; };
  const iron = C(color);
  const parts: Part[] = [{ geometry: flat(g), color: iron, wrap: 0.25, shine: 0.55, shade: (_x, y) => 0.85 + 14 * Math.max(0, y) }];
  // the hooks at the tips and the toe calk
  for (const s of [-1, 1]) {
    const a = s > 0 ? -SHOE.gap : Math.PI + SHOE.gap;
    const hook = new RoundedBoxGeometry(0.021, 0.026, 0.016, 2, 0.005);
    hook.translate(SHOE.a * Math.cos(a) - s * 0.007, 0, -SHOE.a * SHOE.stretch * Math.sin(a) + 0.004);
    parts.push({ geometry: hook, color: iron, wrap: 0.25, shine: 0.6 });
  }
  const toe = new RoundedBoxGeometry(0.05, 0.026, 0.014, 2, 0.005).translate(0, 0, -SHOE.a * SHOE.stretch - 0.004);
  parts.push({ geometry: toe, color: iron, wrap: 0.25, shine: 0.6 });
  return parts;
}

// --- soft shadows under them ------------------------------------------------------------

/** One flat shape of many soft round shadows, moved about on the ground. */
export class Shadows {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly seen: string[];
  constructor(count: number, material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.seen = new Array(count).fill('');
    const uv: number[] = []; const ix: number[] = []; const up: number[] = [];
    for (let i = 0; i < count; i++) {
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); up.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      const a = i * 4; ix.push(a, a + 2, a + 1, a, a + 3, a + 2);
    }
    g.setAttribute('position', this.pos); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.userData.noBake = true; this.mesh.matrixAutoUpdate = false;
  }
  /** `slope`: height gained per metre toward -z (on a cornhole board). */
  set(i: number, x: number, y: number, z: number, r: number, slope = 0) {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},${r.toFixed(3)}`;
    if (this.seen[i] === key) return;
    this.seen[i] = key;
    const k = i * 4;
    this.pos.setXYZ(k, x - r, y + r * slope, z - r); this.pos.setXYZ(k + 1, x + r, y + r * slope, z - r);
    this.pos.setXYZ(k + 2, x + r, y - r * slope, z + r); this.pos.setXYZ(k + 3, x - r, y - r * slope, z + r);
    this.pos.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); }
}
