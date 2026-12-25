// Lighting for the garden, worked out once while it loads.
//
// Outside there are dozens of small warm lamps. Real lights that many would
// be far too slow on a phone, so instead every corner and every leaf gets its
// colour from the lamps around it here, once, and is then drawn with plain
// unlit materials. It looks lit and costs almost nothing per frame.

import * as THREE from 'three';

export interface Lamp {
  x: number; y: number; z: number;
  r: number; g: number; b: number;
  /** How far the light reaches (metres). */
  reach: number;
  /** Spot direction (unit) and how tight it is; no direction means all round. */
  dx?: number; dy?: number; dz?: number; cone?: number;
}

export function lamp(x: number, y: number, z: number, color: string, power: number, reach: number, spot?: { to: [number, number, number]; cone: number }): Lamp {
  const c = new THREE.Color(color);
  const l: Lamp = { x, y, z, r: c.r * power, g: c.g * power, b: c.b * power, reach };
  if (spot) {
    const dx = spot.to[0] - x;
    const dy = spot.to[1] - y;
    const dz = spot.to[2] - z;
    const n = Math.hypot(dx, dy, dz) || 1;
    l.dx = dx / n; l.dy = dy / n; l.dz = dz / n; l.cone = spot.cone;
  }
  return l;
}

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
export const LED = '#ffcf86';
const CELL = 2;
const NONE: readonly Lamp[] = [];

export interface Rgb { r: number; g: number; b: number }

/** Light arriving at a point facing (nx, ny, nz): the dusk sky plus every lamp in reach. */
export class LightField {
  /** Lamps by where they reach, in 2 m squares, so each point only looks at the few near it. */
  private readonly cells = new Map<number, Lamp[]>();

  private key = NaN;
  private near: readonly Lamp[] = NONE;

  constructor(
    lamps: readonly Lamp[],
    private readonly sky: Rgb = { r: 0.07, g: 0.092, b: 0.185 },
    private readonly ground: Rgb = { r: 0.04, g: 0.042, b: 0.062 },
  ) {
    for (const l of lamps) {
      for (let i = Math.floor((l.x - l.reach) / CELL); i <= Math.floor((l.x + l.reach) / CELL); i++) {
        for (let j = Math.floor((l.z - l.reach) / CELL); j <= Math.floor((l.z + l.reach) / CELL); j++) {
          const key = i * 4096 + j;
          const list = this.cells.get(key);
          if (list) list.push(l); else this.cells.set(key, [l]);
        }
      }
    }
  }

  /** wrap: 0 for hard surfaces, about 0.5 for leaves and fabric (light bleeds round them). */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number, wrap: number, out: Rgb): Rgb {
    const up = ny * 0.5 + 0.5;
    let r = this.ground.r + (this.sky.r - this.ground.r) * up;
    let g = this.ground.g + (this.sky.g - this.ground.g) * up;
    let b = this.ground.b + (this.sky.b - this.ground.b) * up;
    // neighbouring points nearly always share a square: look it up once
    const key = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
    if (key !== this.key) { this.key = key; this.near = this.cells.get(key) ?? NONE; }
    const list = this.near;
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      const lx = l.x - x;
      const ly = l.y - y;
      const lz = l.z - z;
      const d2 = lx * lx + ly * ly + lz * lz;
      if (d2 > l.reach * l.reach) continue;
      const toward = lx * nx + ly * ny + lz * nz;
      if (toward <= 0 && wrap === 0) continue;
      const d = Math.sqrt(d2) || 1e-4;
      const facing = (toward / d + wrap) / (1 + wrap);
      if (facing <= 0) continue;
      let k = d / l.reach;
      k = 1 - k * k;
      let e = (facing * k * k) / (d2 + 0.12);
      if (l.cone !== undefined) {
        const along = -(lx * l.dx! + ly * l.dy! + lz * l.dz!) / d;
        if (along <= 0) continue;
        e *= Math.pow(along, l.cone);
      }
      r += l.r * e;
      g += l.g * e;
      b += l.b * e;
    }
    out.r = r; out.g = g; out.b = b;
    return out;
  }
}

/**
 * The colour a surface ends up: its own colour times the light on it, a touch
 * less saturated (the way eyes see at dusk), plus a little evening haze so
 * shadows stay blue instead of dropping to black.
 */
const HAZE: Rgb = { r: 0.018, g: 0.022, b: 0.036 };
const EXPOSURE = 1.75;
export function finish(r: number, g: number, b: number, out: THREE.Color): THREE.Color {
  const lum = (r * 0.3 + g * 0.59 + b * 0.11) * 0.12;
  return out.setRGB((r * 0.88 + lum) * EXPOSURE + HAZE.r, (g * 0.88 + lum) * EXPOSURE + HAZE.g, (b * 0.88 + lum) * EXPOSURE + HAZE.b);
}
const done = new THREE.Color();

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const nm = new THREE.Matrix3();
const light: Rgb = { r: 0, g: 0, b: 0 };

export interface PartOptions {
  wrap?: number;
  /** Light the part gives off itself (added after lighting). */
  glow?: THREE.Color;
  /** Darkens parts of the surface (0 to 1 result), given a world position. */
  shade?: (x: number, y: number, z: number) => number;
  /** Texture coordinates from the world position, seen square on to each face (metres per tile). */
  tile?: number;
}

/** Collects many shapes into one lit mesh. */
export class Baker {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly uvs: number[] = [];
  private readonly idx: number[] = [];

  constructor(private readonly field: LightField) {}

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, albedo: THREE.Color, opts: PartOptions = {}): this {
    const p = geometry.getAttribute('position');
    const nn = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const base = this.pos.length / 3;
    nm.getNormalMatrix(matrix);
    const { wrap = 0, glow, shade, tile } = opts;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      n.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize();
      this.field.at(v.x, v.y, v.z, n.x, n.y, n.z, wrap, light);
      const s = shade ? shade(v.x, v.y, v.z) : 1;
      this.pos.push(v.x, v.y, v.z);
      finish(albedo.r * light.r * s, albedo.g * light.g * s, albedo.b * light.b * s, done);
      this.col.push(done.r + (glow ? glow.r : 0), done.g + (glow ? glow.g : 0), done.b + (glow ? glow.b : 0));
      if (tile) {
        const ax = Math.abs(n.x);
        const ay = Math.abs(n.y);
        const az = Math.abs(n.z);
        if (ay >= ax && ay >= az) this.uvs.push(v.x / tile, -v.z / tile);
        else if (ax > az) this.uvs.push(v.z / tile, v.y / tile);
        else this.uvs.push(v.x / tile, v.y / tile);
      }
      else this.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    const index = geometry.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    geometry.dispose();
    return this;
  }

  /** A box, by its centre and size. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, albedo: THREE.Color, opts: PartOptions & { ry?: number; rx?: number; rz?: number; seg?: number } = {}): this {
    const s = opts.seg ?? 0;
    const cut = (len: number) => (s > 0 ? Math.max(1, Math.min(40, Math.round(len / s))) : 1);
    return this.add(new THREE.BoxGeometry(w, h, d, cut(w), cut(h), cut(d)), place(x, y, z, opts.rx, opts.ry, opts.rz), albedo, opts);
  }

  /** A flat rectangle on the ground, facing up, cut finely enough to show pools of light. */
  ground(x0: number, x1: number, z0: number, z1: number, y: number, albedo: THREE.Color, opts: PartOptions & { cell?: number } = {}): this {
    const c = opts.cell ?? 0.2;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.max(1, Math.ceil((x1 - x0) / c)), Math.max(1, Math.ceil((z1 - z0) / c)));
    return this.add(g, place((x0 + x1) / 2, y, (z0 + z1) / 2, -Math.PI / 2), albedo, opts);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A position and turn as a matrix. */
export function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(s, s, s),
  );
}

/** A tapering, slightly knobbly limb along a path: trunks, branches, posts. */
export function limb(points: THREE.Vector3[], r0: number, r1: number, sides: number, steps: number, knobbly = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(steps, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const uvs: number[] = [];
  const length = curve.getLength();
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, p);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const bump = 1 + knobbly * (Math.sin(a * 7 + t * 9) * 0.5 + Math.sin(a * 13 - t * 21) * 0.3 + Math.sin(t * 31 + a * 3) * 0.2);
      const c = Math.cos(a) * r * bump;
      const s = Math.sin(a) * r * bump;
      pos.push(
        p.x + frames.normals[i].x * c + frames.binormals[i].x * s,
        p.y + frames.normals[i].y * c + frames.binormals[i].y * s,
        p.z + frames.normals[i].z * c + frames.binormals[i].z * s,
      );
      uvs.push((j / sides) * Math.max(1, Math.round(r0 * 6)), t * length * 0.32);
      if (i < steps && j < sides) {
        const a0 = i * (sides + 1) + j;
        const b0 = a0 + sides + 1;
        idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Size of one part of the garden (metres), see Scatter.build. */
const PART = 13;

/** Many small cards (leaves, flowers) or blades, each lit on its own. */
export class Scatter {
  private readonly mats: THREE.Matrix4[] = [];
  private readonly cols: THREE.Color[] = [];

  constructor(private readonly field: LightField) {}

  /** (nx, ny, nz) is the way out of the plant, used for lighting; `most` caps the brightness. */
  put(matrix: THREE.Matrix4, albedo: THREE.Color, nx: number, ny: number, nz: number, shade = 1, wrap = 0.55, most = 0): void {
    const e = matrix.elements;
    this.field.at(e[12], e[13], e[14], nx, ny, nz, wrap, light);
    this.mats.push(matrix);
    const c = finish(albedo.r * light.r * shade, albedo.g * light.g * shade, albedo.b * light.b * shade, new THREE.Color());
    // pale flowers right beside a lamp must not glow like bulbs
    const peak = Math.max(c.r, c.g, c.b);
    if (most > 0 && peak > most) c.multiplyScalar((most + (peak - most) * 0.12) / peak);
    this.cols.push(c);
  }

  /** One mesh for each part of the garden, so the parts behind you are not drawn. */
  build(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.InstancedMesh[] {
    const parts = new Map<string, number[]>();
    this.mats.forEach((m, i) => {
      const key = `${Math.floor(m.elements[12] / PART)}:${Math.floor(m.elements[14] / PART)}`;
      const list = parts.get(key);
      if (list) list.push(i); else parts.set(key, [i]);
    });
    return [...parts.values()].map((list) => {
      const m = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((from, i) => { m.setMatrixAt(i, this.mats[from]); m.setColorAt(i, this.cols[from]); });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      return m;
    });
  }
}
