// The forest's graphics kit: shapes, light and materials.
//
// Hundreds of plants give off their own light here. Working all of that out
// live would be impossible on a phone, so each surface remembers, from when it
// was built, how much light reaches it and which way most of that light comes
// from. The picture is then finished for every single dot on screen: bark
// ridges catch the glow from the side it is really on, wet stone shines, thin
// leaves let light through, and far things fade into blue night air.

import * as THREE from 'three';
import type { Lamp } from './gardenBake';
import { NOISE } from './gardenSky';

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// --- light ----------------------------------------------------------------------

const CELL = 3;
export interface Gathered { ar: number; ag: number; ab: number; lr: number; lg: number; lb: number; dx: number; dy: number; dz: number }

export class GlowField {
  private readonly cells = new Map<number, Lamp[]>();
  constructor(lamps: readonly Lamp[]) {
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

  /** All light at a point: a soft part from everywhere, and the strongest part with its direction. */
  at(x: number, y: number, z: number, out: Gathered): Gathered {
    let r = 0; let g = 0; let b = 0; let dx = 0; let dy = 0; let dz = 0; let all = 0;
    for (const l of this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? []) {
      const lx = l.x - x; const ly = l.y - y; const lz = l.z - z;
      const d2 = lx * lx + ly * ly + lz * lz;
      if (d2 > l.reach * l.reach) continue;
      const d = Math.sqrt(d2) || 1e-4;
      let k = d / l.reach;
      k = 1 - k * k;
      const e = (k * k) / (d2 + 0.32);
      r += l.r * e; g += l.g * e; b += l.b * e;
      const w = (l.r * 0.3 + l.g * 0.55 + l.b * 0.3) * e;
      dx += (lx / d) * w; dy += (ly / d) * w; dz += (lz / d) * w; all += w;
    }
    const n = Math.hypot(dx, dy, dz);
    // how much of it agrees on one direction
    const one = all > 0 ? Math.min(1, n / all) : 0;
    const soft = 1 - 0.78 * one;
    out.ar = r * soft * 0.5; out.ag = g * soft * 0.5; out.ab = b * soft * 0.5;
    out.lr = r * one; out.lg = g * one; out.lb = b * one;
    if (n > 1e-6) { out.dx = dx / n; out.dy = dy / n; out.dz = dz / n; } else { out.dx = 0; out.dy = 1; out.dz = 0; }
    return out;
  }
}

// --- shapes -----------------------------------------------------------------------

/** Builds one plant or prop out of tubes, blades and turned shapes. `glow`: how strongly each spot shines (0 to 1). */
export class Shape {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; glow: number[] = []; idx: number[] = [];

  private vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color, g: number, sway: number) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.tint.push(c.r, c.g, c.b); this.glow.push(g, sway);
  }

  /** A grid of points `at(u, v)`, with smooth normals worked out from its neighbours. */
  sheet(nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => void, col: (u: number, v: number) => THREE.Color, glow: (u: number, v: number) => number, sway: (u: number, v: number) => number = () => 0, uvOf: (u: number, v: number) => [number, number] = (u, v) => [u, v], flip = false): this {
    const base = this.pos.length / 3;
    const p = v3(0, 0, 0); const a = v3(0, 0, 0); const b = v3(0, 0, 0); const n = v3(0, 0, 0);
    const e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu; const v = j / nv;
      at(u, v, p);
      at(Math.min(1, u + e), v, a); at(Math.max(0, u - e), v, b); const du = a.clone().sub(b);
      at(u, Math.min(1, v + e), a); at(u, Math.max(0, v - e), b); const dv = a.clone().sub(b);
      n.crossVectors(dv, du);
      if (n.lengthSq() < 1e-16) { at(u, Math.min(1, v + 0.02), a); at(u, Math.max(0, v - 0.02), b); n.copy(a).sub(b).cross(du); }
      if (n.lengthSq() < 1e-16) n.set(0, 1, 0);
      n.normalize();
      if (flip) n.negate();
      const [tu, tv] = uvOf(u, v);
      this.vert(p, n, tu, tv, col(u, v), glow(u, v), sway(u, v));
      if (i < nu && j < nv) {
        const q = base + j * (nu + 1) + i;
        if (flip) this.idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1);
        else this.idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
      }
    }
    return this;
  }

  /** A round tube along points, `r(t)` thick, `rough(a, t)` bumps it. */
  tube(points: THREE.Vector3[], r: (t: number) => number, sides: number, steps: number, col: (t: number) => THREE.Color, glow: (t: number) => number = () => 0, sway: (t: number) => number = () => 0, rough?: (a: number, t: number) => number, tile = 0.4): this {
    const curve = new THREE.CatmullRomCurve3(points);
    const f = curve.computeFrenetFrames(steps, false);
    const len = curve.getLength();
    const base = this.pos.length / 3;
    const p = v3(0, 0, 0); const n = v3(0, 0, 0); const q = v3(0, 0, 0);
    const round = Math.max(1, Math.round((r(0) * 6.28) / (tile * 2.4)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      curve.getPointAt(t, p);
      const rr = r(t);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const k = rough ? rough(a, t) : 1;
        n.set(0, 0, 0).addScaledVector(f.normals[i], Math.cos(a)).addScaledVector(f.binormals[i], Math.sin(a));
        q.copy(p).addScaledVector(n, rr * k);
        if (rough) {
          const d = (rough(a + 0.06, t) - rough(a - 0.06, t)) / 0.12;
          n.addScaledVector(f.normals[i], Math.sin(a) * d).addScaledVector(f.binormals[i], -Math.cos(a) * d).normalize();
        }
        this.vert(q, n, (j / sides) * round, (t * len) / (tile * 2.4), col(t), glow(t), sway(t));
        if (i < steps && j < sides) { const o = base + i * (sides + 1) + j; this.idx.push(o, o + 1, o + sides + 1, o + 1, o + sides + 2, o + sides + 1); }
      }
    }
    return this;
  }

  /** A leaf blade along points: `w(t)` half width, `cup` folds it into a channel, `up` is roughly its face. */
  blade(points: THREE.Vector3[], w: (t: number) => number, cup: number, across: number, steps: number, up: THREE.Vector3, col: (u: number, t: number) => THREE.Color, glow: (u: number, t: number) => number, sway: (t: number) => number = (t) => t): this {
    const curve = new THREE.CatmullRomCurve3(points);
    const at = (u: number, t: number, out: THREE.Vector3) => {
      const c = curve.getPoint(t);
      const d = curve.getTangent(t);
      const side = v3(0, 0, 0).crossVectors(d, up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      const face = v3(0, 0, 0).crossVectors(side, d).normalize();
      const x = (u - 0.5) * 2;
      out.copy(c).addScaledVector(side, x * w(t)).addScaledVector(face, Math.abs(x) * w(t) * cup);
    };
    return this.sheet(across, steps, at, col, glow, (_u, t) => sway(t), undefined, true);
  }

  /** Turned on an axis: profile [radius, height], `ridge(a, k)` shapes it as it goes round. */
  lathe(profile: ReadonlyArray<readonly [number, number]>, sides: number, col: (k: number) => THREE.Color, glow: (k: number) => number, ridge?: (a: number, k: number) => number, sway = 0, bend?: (y: number) => [number, number], flip = false): this {
    const n = profile.length - 1;
    const sample = (t: number): [number, number] => {
      const x = t * n; const i = Math.min(n - 1, Math.floor(x)); const f = x - i;
      const p0 = profile[Math.max(0, i - 1)]; const p1 = profile[i]; const p2 = profile[i + 1]; const p3 = profile[Math.min(n, i + 2)];
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
      return [Math.max(0, c(p0[0], p1[0], p2[0], p3[0])), c(p0[1], p1[1], p2[1], p3[1])];
    };
    return this.sheet(sides, n * 2, (u, v, out) => {
      const a = u * Math.PI * 2;
      const [r, y] = sample(v);
      const k = ridge ? ridge(a, v) : 1;
      const [bx, bz] = bend ? bend(y) : [0, 0];
      out.set(Math.cos(a) * r * k + bx, y, Math.sin(a) * r * k + bz);
    }, (_u, v) => col(v), (_u, v) => glow(v), () => sway, undefined, flip);
  }

  move(m: THREE.Matrix4, from = 0): this {
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const p = v3(0, 0, 0);
    for (let i = from * 3; i < this.pos.length; i += 3) {
      p.set(this.pos[i], this.pos[i + 1], this.pos[i + 2]).applyMatrix4(m); this.pos[i] = p.x; this.pos[i + 1] = p.y; this.pos[i + 2] = p.z;
      p.set(this.nor[i], this.nor[i + 1], this.nor[i + 2]).applyMatrix3(nm).normalize(); this.nor[i] = p.x; this.nor[i + 1] = p.y; this.nor[i + 2] = p.z;
    }
    return this;
  }

  get count() { return this.pos.length / 3; }

  /** Adds another shape, moved by `m`. */
  join(s: Shape, m: THREE.Matrix4): this {
    const from = this.count;
    for (const x of s.pos) this.pos.push(x);
    for (const x of s.nor) this.nor.push(x);
    for (const x of s.uv) this.uv.push(x);
    for (const x of s.tint) this.tint.push(x);
    for (const x of s.glow) this.glow.push(x);
    for (const x of s.idx) this.idx.push(x + from);
    return m === ONE ? this : this.move(m, from);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute('shine', new THREE.Float32BufferAttribute(this.glow, 2));
    g.setIndex(this.idx);
    return g;
  }
}

// --- lit pieces -------------------------------------------------------------------------

const ONE = new THREE.Matrix4();
const got: Gathered = { ar: 0, ag: 0, ab: 0, lr: 0, lg: 0, lb: 0, dx: 0, dy: 1, dz: 0 };

/** One off pieces (ground, trunks, rocks), each spot remembering its own light. Split in squares so what is behind you is skipped. */
export class Still {
  private readonly parts = new Map<string, Shape>();
  private readonly size: number;
  constructor(size = 18) { this.size = size; }
  add(s: Shape, x: number, z: number): this {
    const key = `${Math.floor(x / this.size)}:${Math.floor(z / this.size)}`;
    const p = this.parts.get(key);
    if (p) p.join(s, ONE); else this.parts.set(key, s);
    return this;
  }
  /** Lights and finishes each square, a little at a time. `done` gets the square's name and its mesh. */
  *build(field: GlowField, material: THREE.Material, done: (key: string, mesh: THREE.Mesh) => void): Generator<void> {
    for (const [key, s] of this.parts) {
      const n = s.count;
      const soft = new Float32Array(n * 3); const lit = new Float32Array(n * 3); const from = new Float32Array(n * 3);
      const p = s.pos; const q = s.nor;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        field.at(p[o] + q[o] * 0.05, p[o + 1] + q[o + 1] * 0.05, p[o + 2] + q[o + 2] * 0.05, got);
        soft[o] = got.ar; soft[o + 1] = got.ag; soft[o + 2] = got.ab; lit[o] = got.lr; lit[o + 1] = got.lg; lit[o + 2] = got.lb; from[o] = got.dx; from[o + 1] = got.dy; from[o + 2] = got.dz;
        if (i % 3000 === 2999) yield;
      }
      const g = s.geometry();
      g.setAttribute('soft', new THREE.BufferAttribute(soft, 3));
      g.setAttribute('lit', new THREE.BufferAttribute(lit, 3));
      g.setAttribute('from', new THREE.BufferAttribute(from, 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.matrixAutoUpdate = false;
      m.layers.set(1);
      done(key, m);
      yield;
    }
    this.parts.clear();
  }
}

// --- plants ---------------------------------------------------------------------------------
//
// Twenty thousand plants, and only the ones in view are drawn. Everything
// about each plant (place, light, colour) sits in one picture on the graphics
// card. Each frame a short list of numbers says which ones to draw, and at
// which of three levels of detail.

/** Drawn only by you, never by the club's mirror floor. */
export const FOREST_LAYER = 1;
/** Drawn only in the water's reflection. */
export const MIRROR_LAYER = 3;

const TEXELS = 7;
const ACROSS = 146 * TEXELS;

export interface Kind {
  /** Fine, simple and distant forms. */
  forms: readonly [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  material: THREE.Material;
  /** Where on the plant its light is measured (metres above its root). */
  probe: number;
  /** Changes to the simple form, then to the distant one, and is not drawn beyond. */
  near: number; mid: number; seen: number;
  /** Shown in the water's reflection up to this far away (0: never). */
  mirror: number;
}
interface Plant { m: THREE.Matrix4; tint: THREE.Color; shine: THREE.Color }
interface Drawn { mesh: THREE.Mesh; list: THREE.InstancedBufferAttribute; count: number }
/** Adds plant `id` to a drawing list. `k`: 1 all of it; between, that share of its dots (minus: the other share); 2 to 3, that much of its full size. */
function draw(q: Drawn, id: number, k: number): void {
  const a = q.list.array as Float32Array;
  a[q.count * 2] = id; a[q.count * 2 + 1] = k; q.count++;
}
/** One form of a plant melts into the next over the last part of its range, and small far ones grow up out of the ground, so nothing ever pops into view. */
const MELT = 0.93;
const RISE = 0.72;
interface Flock { kind: Kind; first: number; n: number; /** x, y, z, radius of each. */ balls: Float32Array; drawn: Drawn[]; mirrored: Drawn | null }

const planes = new THREE.Frustum();
const both = new THREE.Matrix4();
const ahead = new THREE.Vector3();

export class Herd {
  private readonly plants = new Map<Kind, Plant[]>();
  private readonly flocks: Flock[] = [];
  private texture: THREE.DataTexture | null = null;
  private readonly data = { value: null as THREE.DataTexture | null };
  readonly group = new THREE.Group();
  private readonly last = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), fov: 0, reach: 0 };

  put(kind: Kind, m: THREE.Matrix4, tint: THREE.Color, shine: THREE.Color): void {
    const l = this.plants.get(kind);
    if (l) l.push({ m, tint, shine }); else this.plants.set(kind, [{ m, tint, shine }]);
  }

  /** Works out every plant's light and gets the drawing lists ready, a little at a time. */
  *build(field: GlowField): Generator<void> {
    let total = 0;
    for (const l of this.plants.values()) total += l.length;
    const rows = Math.max(1, Math.ceil((total * TEXELS) / ACROSS));
    const d = new Float32Array(ACROSS * rows * 4);
    let at = 0;
    const c = new THREE.Vector3();
    const size = new THREE.Vector3();
    for (const [kind, list] of this.plants) {
      const first = at;
      const n = list.length;
      const balls = new Float32Array(n * 4);
      if (!kind.forms[1].boundingSphere) kind.forms[1].computeBoundingSphere();
      const sphere = kind.forms[1].boundingSphere as THREE.Sphere;
      for (let i = 0; i < n; i++) {
        const { m, tint, shine } = list[i];
        const e = m.elements;
        const o = at * TEXELS * 4;
        field.at(e[12], e[13] + kind.probe, e[14], got);
        d.set([
          e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14],
          got.ar, got.ag, got.ab, got.dx, got.lr, got.lg, got.lb, got.dy, tint.r, tint.g, tint.b, got.dz, shine.r, shine.g, shine.b, 0,
        ], o);
        c.copy(sphere.center).applyMatrix4(m);
        size.setFromMatrixScale(m);
        balls.set([c.x, c.y, c.z, sphere.radius * Math.max(size.x, size.y, size.z) + 0.15], i * 4);
        at++;
        if (i % 400 === 399) yield;
      }
      const make = (shape: THREE.BufferGeometry, layer: number): Drawn => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [k, a] of Object.entries(shape.attributes)) g.setAttribute(k, a);
        g.setIndex(shape.getIndex());
        const ids = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
        ids.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('who', ids);
        g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, kind.material);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.visible = false;
        mesh.layers.set(layer);
        this.group.add(mesh);
        return { mesh, list: ids, count: 0 };
      };
      const forms: Drawn[] = [];
      kind.forms.forEach((f, i) => forms.push(i > 0 && f === kind.forms[i - 1] ? forms[i - 1] : make(f, FOREST_LAYER)));
      this.flocks.push({ kind, first, n, balls, drawn: forms, mirrored: kind.mirror > 0 ? make(kind.forms[2], MIRROR_LAYER) : null });
      const u = (kind.material as THREE.ShaderMaterial).uniforms;
      u.plants = this.data;
      yield;
    }
    this.plants.clear();
    const t = new THREE.DataTexture(d, ACROSS, rows, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    this.texture = t;
    this.data.value = t;
  }

  /** Picks what to draw from here. `reach` scales every distance (below 1 on slower devices). */
  see(camera: THREE.PerspectiveCamera, reach: number, mirror: boolean): void {
    const l = this.last;
    if (l.p.distanceToSquared(camera.position) < 0.03 && Math.abs(l.q.dot(camera.quaternion)) > 0.99996 && l.fov === camera.fov * camera.aspect && l.reach === (mirror ? reach : -reach)) return;
    l.p.copy(camera.position); l.q.copy(camera.quaternion); l.fov = camera.fov * camera.aspect; l.reach = mirror ? reach : -reach;
    planes.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const P = planes.planes;
    camera.getWorldDirection(ahead);
    const { x, y, z } = camera.position;
    for (const f of this.flocks) {
      const { near, mid, seen, mirror: glass } = f.kind;
      const far = seen * reach;
      for (const q of f.drawn) q.count = 0;
      const m = mirror ? f.mirrored : null;
      if (f.mirrored) f.mirrored.count = 0;
      const b = f.balls;
      for (let i = 0; i < f.n; i++) {
        const o = i * 4;
        const dx = b[o] - x; const dy = b[o + 1] - y; const dz = b[o + 2] - z; const r = b[o + 3];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
        if (d > far) continue;
        const flat = dx * ahead.x + dz * ahead.z;
        if (m && d < glass && flat > -r - 1) draw(m, f.first + i, d > glass * RISE ? 2 + (glass - d) / (glass * (1 - RISE)) : 1);
        // a little wider than the picture, so nothing appears late while you turn
        const slack = r + 0.3 + Math.max(0, d) * 0.03;
        let out = false;
        for (let k = 0; k < 4 && !out; k++) { const p = P[k]; out = p.normal.x * b[o] + p.normal.y * b[o + 1] + p.normal.z * b[o + 2] + p.constant < -slack; }
        if (out) continue;
        const id = f.first + i;
        const n0 = near * reach; const n1 = mid * reach;
        const lod = d < n0 ? 0 : d < n1 ? 1 : 2;
        const edge = lod === 0 ? n0 : n1;
        if (lod < 2 && d > edge * MELT && f.drawn[lod] !== f.drawn[lod + 1]) {
          const k = (edge - d) / (edge * (1 - MELT));
          draw(f.drawn[lod], id, Math.min(0.999, Math.max(0.001, k)));
          draw(f.drawn[lod + 1], id, -Math.min(0.999, Math.max(0.001, 1 - k)));
        } else draw(f.drawn[lod], id, d > far * RISE ? 2 + (far - d) / (far * (1 - RISE)) : 1);
      }
      for (const q of f.mirrored ? [...f.drawn, f.mirrored] : f.drawn) {
        q.mesh.visible = q.count > 0;
        (q.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = q.count;
        if (!q.count) continue;
        q.list.clearUpdateRanges();
        q.list.addUpdateRange(0, q.count * 2);
        q.list.needsUpdate = true;
      }
    }
  }

  /** Every drawing, each with one plant in it: for getting the graphics card ready. */
  sample(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const f of this.flocks) for (const q of new Set(f.mirrored ? [...f.drawn, f.mirrored] : f.drawn)) {
      q.count = 0; draw(q, f.first, 1);
      q.list.clearUpdateRanges(); q.list.needsUpdate = true;
      (q.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 1;
      out.push(q.mesh);
    }
    this.forget();
    return out;
  }

  /** Looks again next time, even if you have not moved. */
  forget(): void { this.last.p.set(1e9, 0, 0); }

  dispose(): void {
    this.texture?.dispose();
    for (const f of this.flocks) for (const q of [...f.drawn, f.mirrored]) q?.mesh.geometry.dispose();
  }
}

// --- materials ------------------------------------------------------------------------------

/** Shared by every forest material: time, moonlight and the night air. */
export const AIR = {
  t: { value: 0 },
  moonDir: { value: new THREE.Vector3(0.62, 0.58, 0.42).normalize() },
  moon: { value: new THREE.Color(0.30, 0.44, 0.86) },
  airNear: { value: new THREE.Color(0.014, 0.062, 0.105) },
  airFar: { value: new THREE.Color(0.026, 0.082, 0.205) },
  airWarm: { value: new THREE.Color(0.078, 0.036, 0.178) },
  thick: { value: 0.0185 },
  /** 1 while you look at it from the terrace, where the sun is only just down; 0 once you are inside. */
  dusk: { value: 0 },
  /** 0: not there yet, 1: all here. The forest arrives softly, dot by dot, as the gate opens. */
  here: { value: 1 },
  /** People the plants can feel: x, z and how strongly (you, where you just were, and friends near you). */
  folk: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) },
};

export const AIR_GLSL = /* glsl */ `
uniform vec3 airNear; uniform vec3 airFar; uniform vec3 airWarm; uniform float thick; uniform float here; uniform float dusk; uniform vec3 moonDir; uniform vec3 moon; uniform float t;
/** Part of the way between two shapes: each is drawn in its own share of the dots. */
void melt(float k) {
  if (k > 0.9995) return;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (k > 0.0 ? n >= k : n < 1.0 + k) discard;
}
void arrive() {
  if (here < 0.999 && here <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
}
/** Night air: nothing close up, then blue and violet with distance, denser low down. It never glows on its own. */
vec3 throughAir(vec3 c, vec3 p, vec3 eye) {
  vec3 r = p - eye; float d = length(r); r /= max(d, 1e-4);
  float dense = thick * (0.72 + 0.55 * exp(-max(p.y, 0.0) * 0.22));
  float k = 1.0 - exp(-pow(max(d - 5.0, 0.0) * dense, 1.25));
  float side = 0.5 + 0.5 * sin(atan(r.x, r.z) * 2.0 + 0.6 + p.x * 0.012);
  vec3 far = mix(airFar, airWarm, side * 0.62);
  far = mix(airNear, far, smoothstep(0.1, 0.75, k)) * (0.75 + 0.5 * smoothstep(-0.1, 0.35, r.y));
  far *= 1.0 + 0.9 * pow(max(dot(r, moonDir), 0.0), 6.0);
  // from the terrace the wood stands dark against the evening, going to plum with distance, not blue
  far = mix(far * 1.12, vec3(0.052, 0.027, 0.066) * (0.8 + 0.5 * smoothstep(0.25, -0.05, r.y)), dusk);
  c = mix(c * mix(1.3, 0.5, dusk * smoothstep(8.0, 20.0, d)), far, max(k, dusk * smoothstep(12.0, 46.0, d) * 0.85));
  // one broken number would blank the whole picture once the glow spreads it, so none may leave here
  return (c.r >= 0.0 && c.r < 60.0 && c.g >= 0.0 && c.g < 60.0 && c.b >= 0.0 && c.b < 60.0) ? c : vec3(0.0);
}
`;

export interface Finish {
  map?: THREE.Texture;
  /** Relief from the texture's height (its alpha). */
  bump?: number;
  /** Wet shine: strength and tightness. */
  wet?: number; tight?: number;
  /** Light coming through from behind (leaves, petals). */
  thin?: number;
  sway?: number;
  cut?: number;
  crowd?: boolean;
  side?: THREE.Side;
  /** Moss on upward faces (0 to 1). */
  moss?: number;
  /** What the inside of a shining part looks like: 0 smooth, 1 leaf veins, 2 long ribs, 3 a dark web over a lit skin, 4 spots, 5 silk, 6 coral. */
  inner?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** How bright the outer side of a skin is, next to its inside. */
  front?: number;
  /** Something that moves (a canoe): its light is set as it goes. */
  mover?: boolean;
  /** Veins and mottling worked out from the leaf's own shape. */
  leafy?: boolean;
  /** A light fitting: shines in its own colour. */
  self?: boolean;
  /** One of two forms that melt into each other with distance (see `part`). */
  melt?: boolean;
  /** Moonlight reaching it (0 to 1). */
  sky?: number;
}

export function forestMaterial(f: Finish): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    // plants all share a handful of programs (what differs is a number, not new code), so there is little to prepare
    side: f.crowd ? THREE.DoubleSide : f.side ?? THREE.FrontSide,
    toneMapped: false,
    defines: {
      ...(f.map ? { MAP: 1 } : {}), ...(f.crowd ? { CROWD: 1, ACROSS } : {}), ...(f.mover ? { MOVER: 1 } : {}), ...(f.self ? { SELF: 1 } : {}), ...(f.leafy ? { LEAFY: 1 } : {}), ...(f.cut ? { CUT: 1 } : {}), ...(f.melt ? { MELT: 1 } : {}),
    },
    uniforms: {
      ...AIR, map: { value: f.map ?? null }, bump: { value: f.bump ?? 0 }, wet: { value: f.wet ?? 0 }, tight: { value: f.tight ?? 40 },
      thin: { value: f.thin ?? 0 }, ...(f.mover ? { mSoft: { value: new THREE.Vector3() }, mLit: { value: new THREE.Vector3() }, mFrom: { value: new THREE.Vector3(0, 1, 0) }, warmth: { value: 1 } } : {}), sway: { value: f.sway ?? 0 }, skyK: { value: f.sky ?? 0.6 },
      moss: { value: f.moss ?? 0 }, inside: { value: f.inner ?? 0 }, front: { value: f.front ?? 1 }, cut: { value: f.cut ?? 0 }, part: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 tint; attribute vec2 shine;
      #if !defined(CROWD) && !defined(MOVER)
        attribute vec3 soft; attribute vec3 lit; attribute vec3 from;
      #endif
      #ifdef CROWD
        attribute vec2 who; varying float vPart; uniform highp sampler2D plants;
        vec4 fact(int k) { int i = int(who.x + 0.5) * 7 + k; return texelFetch(plants, ivec2(i % ACROSS, i / ACROSS), 0); }
      #endif
      #ifdef MOVER
        uniform vec3 mSoft; uniform vec3 mLit; uniform vec3 mFrom; uniform float warmth;
      #endif
      #ifdef CROWD
        uniform vec4 folk[5];
      #endif
      uniform float t; uniform float sway;
      varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vTint; varying vec3 vSoft; varying vec3 vLit; varying vec3 vFrom; varying vec3 vBeam; varying float vShine; varying float vUp;
      void main() {
        vUp = 1.0;
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef CROWD
          vec4 r0 = fact(0), r1 = fact(1), r2 = fact(2), f3 = fact(3), f4 = fact(4), f5 = fact(5);
          vPart = who.y > 1.5 ? 1.0 : who.y;
          if (who.y > 1.5) p.xyz *= smoothstep(0.0, 1.0, who.y - 2.0);
          p = vec4(dot(r0, p), dot(r1, p), dot(r2, p), 1.0);
          n = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
          vUp = p.y - r1.w;
        #else
          p = modelMatrix * p; n = mat3(modelMatrix) * n;
        #endif
        if (sway > 0.0) {
          float ph = p.x * 0.7 + p.z * 0.9;
          p.xz += vec2(sin(t * 0.9 + ph), cos(t * 0.7 + ph * 1.3)) * sway * shine.y + vec2(sin(t * 2.3 + ph * 3.0)) * sway * 0.22 * shine.y;
        }
        vP = p.xyz; vN = normalize(n); vUv = uv; vTint = tint; vShine = shine.x;
        #if defined(CROWD)
          vSoft = f3.xyz; vLit = f4.xyz; vFrom = vec3(f3.w, f4.w, f5.w); vTint *= f5.xyz; vBeam = fact(6).xyz;
          // plants answer whoever goes by: their light rises, runs up them, and sinks again behind you
          float felt = 0.0;
          for (int i = 0; i < 5; i++) { vec2 q = vec2(r0.w, r2.w) - folk[i].xy; felt += folk[i].z * exp(-dot(q, q) * 0.075); }
          felt = min(felt, 1.0);
          vBeam *= 1.0 + felt * (0.75 + 0.45 * sin(t * 2.4 - vUp * 3.0 + r0.w * 1.3 + r2.w));
        #else
          #ifdef MOVER
            vSoft = mSoft; vLit = mLit; vFrom = mFrom;
          #else
            vSoft = soft; vLit = lit; vFrom = from;
          #endif
          vBeam = vec3(0.0);
          #ifdef SELF
            vBeam = tint;
            #ifdef MOVER
              vBeam *= warmth;
            #endif
          #endif
        #endif
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      uniform sampler2D map; uniform float bump; uniform float wet; uniform float tight; uniform float thin; uniform float skyK; uniform float moss; uniform float inside; uniform float front; uniform float cut; uniform float part;
      #ifdef CROWD
        varying float vPart;
      #endif
      varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vTint; varying vec3 vSoft; varying vec3 vLit; varying vec3 vFrom; varying vec3 vBeam; varying float vShine; varying float vUp;
      void main() {
        // (asked before any choice is made: asked later, some laptops answer nonsense)
        float wideV = fwidth(vUv.y);
        arrive();
        #ifdef CROWD
          melt(vPart);
        #endif
        #ifdef MELT
          melt(part);
        #endif
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vP);
        if (!gl_FrontFacing) N = -N;
        vec3 alb = vTint;
        float high = 0.5;
        #ifdef LEAFY
          // midrib, side veins and the uneven green of a living leaf
          float near = 1.0 - smoothstep(4.0, 14.0, distance(vP, cameraPosition));
          float off = abs(vUv.x - 0.5);
          float ribL = exp(-off * off * 900.0);
          float sideV = pow(abs(sin((vUv.y * 9.0 - off * 5.0) * 3.1416)), 10.0);
          alb *= mix(1.0, 0.74 + 0.34 * smoothstep(0.0, 0.5, off) + 0.45 * ribL + 0.20 * sideV, near);
          alb *= 0.66 + 0.68 * vn(vP.xz * 7.0 + vP.y * 5.0);
          alb = mix(alb, alb * vec3(1.35, 1.12, 0.55), 0.5 * smoothstep(0.55, 0.85, vn(vP.zx * 2.3 + 11.0)));
        #endif
        // little light finds its way down to where a plant leaves the ground
        float shade = 1.0;
        #ifdef CROWD
          shade = vUp < 0.0 ? 1.0 : mix(0.22, 1.0, smoothstep(0.0, 0.42, vUp));
        #endif
        vec3 lit = vLit / (1.0 + 0.45 * max(max(vLit.r, vLit.g), vLit.b)) * shade;
        vec3 softL = vSoft / (1.0 + 0.45 * max(max(vSoft.r, vSoft.g), vSoft.b)) * shade;
        #ifdef MAP
          vec4 tx = texture2D(map, vUv);
          #ifdef CUT
            if (tx.a < cut) discard;
            alb *= tx.rgb;
            high = tx.g;
          #else
            alb *= tx.rgb; high = tx.a;
          #endif
          if (bump > 0.0) {
            vec3 sx = dFdx(vP), sy = dFdy(vP);
            vec3 r1 = cross(sy, N), r2 = cross(N, sx);
            float det = dot(sx, r1) * (gl_FrontFacing ? 1.0 : 1.0);
            float fade = 1.0 - smoothstep(10.0, 34.0, distance(vP, cameraPosition));
            // relief finer than the screen can show would turn into a woven pattern: let it go first
            vec2 grain = vec2(textureSize(map, 0)); vec2 gx = dFdx(vUv) * grain, gy = dFdy(vUv) * grain;
            fade *= 1.0 - smoothstep(1.3, 3.6, sqrt(max(dot(gx, gx), dot(gy, gy))));
            vec3 g = sign(det) * (dFdx(high) * r1 + dFdy(high) * r2);
            N = normalize(abs(det) * N - g * bump * fade);
          }
        #endif
        if (moss > 0.0) {
          float mn = fbm(vP.xz * 1.7 + vP.y * 1.1);
          // turned against each other, and let go before they are finer than the screen, so they never read as cloth
          vec2 g1 = mat2(0.80, 0.60, -0.60, 0.80) * vP.xz + vP.y * 0.55, g2 = mat2(0.36, -0.93, 0.93, 0.36) * vP.xz - vP.y * 0.4;
          float step1 = max(length(dFdx(vP)), length(dFdy(vP)));
          float fine = 0.5 + (vn(g1 * 33.0) - 0.5) * 0.7 * smoothstep(0.030, 0.012, step1) + (vn(g2 * 71.0) - 0.5) * 0.5 * smoothstep(0.014, 0.005, step1) + (vn(g2 * 11.0 + 3.0) - 0.5) * 0.5;
          float mk = smoothstep(0.42, 0.72, N.y * 0.62 + mn * 0.75 - 0.12) * moss;
          alb = mix(alb, mix(vec3(0.035, 0.085, 0.035), vec3(0.12, 0.23, 0.07), fine) * (0.55 + 0.7 * mn), mk);
        }
        vec3 L = normalize(vFrom + vec3(0.0, 1e-3, 0.0));
        float nl = dot(N, L);
        float wrap = thin > 0.0 ? 0.35 : 0.08;
        float diff = max((nl + wrap) / (1.0 + wrap), 0.0);
        // moonlight falls through gaps in the canopy, in patches
        float gaps = smoothstep(0.36, 0.72, vn(vP.xz * 0.42 + vP.y * 0.25) * 0.65 + vn(vP.xz * 1.3 + 7.0) * 0.35);
        float ml = max(dot(N, moonDir), 0.0) * gaps * skyK;
        vec3 night = mix(vec3(0.014, 0.027, 0.048), vec3(0.034, 0.062, 0.125), N.y * 0.5 + 0.5) * mix(0.35, 1.0, min(skyK * 2.0, 1.0));
        vec3 c = alb * (night * shade + softL * (0.72 + 0.28 * N.y) + lit * diff * 1.35 + moon * ml);
        if (thin > 0.0) {
          // light shining through from behind
          float back = max(-nl, 0.0) * (0.35 + 0.65 * pow(max(dot(-V, L), 0.0), 2.0));
          c += alb * vec3(0.8, 1.25, 0.75) * lit * back * thin;
          c += alb * moon * max(dot(-N, moonDir), 0.0) * gaps * skyK * thin * 0.7;
        }
        // a thin edge of moonlit air round dark shapes, so each stands clear of the next
        float rim = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 3.0) * (0.35 + 0.65 * max(dot(N, moonDir) * 0.5 + 0.5, 0.0));
        c += (alb + 0.035) * vec3(0.10, 0.20, 0.42) * rim * skyK * (0.5 + gaps);
        if (wet > 0.0) {
          vec3 H = normalize(L + V + N * 1e-3);
          float fres = 0.05 + 0.60 * pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 5.0);
          float w = wet * (0.35 + 0.9 * high);
          c += lit * smoothstep(0.35, 0.95, length(vFrom)) * pow(max(dot(N, H), 0.0), tight) * w * (0.5 + 2.0 * fres);
          c += moon * pow(max(dot(N, normalize(moonDir + V)), 0.0), tight) * w * gaps * skyK * (0.5 + 3.0 * fres);
          c += night * fres * w * 2.2;
        }
        // parts that shine from inside
        if (vShine > 0.001) {
          float edge = clamp(1.0 - abs(dot(N, V)), 0.0, 1.0);
          float body = 0.62 + 0.55 * (1.0 - edge);
          float pat = 1.0;
          if (inside < 0.5) { } else if (inside < 1.5) {
            float mid = exp(-pow((vUv.x - 0.5) * 9.0, 2.0));
            float vein = pow(abs(sin((vUv.y * 13.0 - abs(vUv.x - 0.5) * 7.0) * 3.1416)), 14.0) * smoothstep(0.02, 0.14, abs(vUv.x - 0.5)) ;
            pat = 0.10 + 1.15 * mid + 0.55 * vein;
          } else if (inside < 2.5) {
            float rib = 0.5 + 0.5 * cos(vUv.x * 6.2832 * 14.0);
            // fine branching veins between the ribs, and a skin that is dim outside and bright within
            float bv = pow(abs(sin(vUv.y * 40.0 + abs(fract(vUv.x * 14.0) - 0.5) * 9.0)), 6.0);
            float fineV = smoothstep(0.10, 0.03, wideV * 9.0) * front;
            pat = 0.34 + 0.60 * rib * rib * rib + 0.16 * bv * fineV + 0.25 * (vn(vec2(vUv.x * 60.0, vUv.y * 9.0)) - 0.5);
            pat *= gl_FrontFacing ? front : 1.12;
          } else if (inside < 3.5) {
            vec2 q = vUv * vec2(7.0, 5.0); q += (vec2(vn(q * 1.3), vn(q * 1.3 + 9.0)) - 0.5) * 0.9;
            vec2 gq = abs(fract(q + vec2(0.5 * floor(q.y), 0.0)) - 0.5);
            float web = smoothstep(0.055, 0.16, min(0.5 - gq.x, 0.5 - gq.y));
            pat = (0.12 + 1.0 * web) * (0.7 + 0.5 * vn(vUv * vec2(34.0, 24.0)));
          } else if (inside < 4.5) {
            vec2 s = vUv * vec2(10.0, 26.0); vec2 si = floor(s); vec2 sf = fract(s) - 0.5; sf += (vec2(h21(si), h21(si + 3.0)) - 0.5) * 0.5;
            pat = 0.10 + 1.5 * smoothstep(0.24, 0.05, length(sf)) * step(0.35, h21(si + 5.0));
          } else if (inside < 5.5) {
            // silk: long fibres, with light pooling unevenly between them
            float fib = vn(vec2(vUv.x * 46.0, vUv.y * 7.0)) * 0.6 + vn(vec2(vUv.x * 120.0, vUv.y * 19.0)) * 0.4;
            pat = 0.45 + 0.75 * fib + 0.55 * smoothstep(0.55, 0.8, vn(vec2(vUv.x * 5.0 + vUv.y * 3.0, vUv.y * 13.0)));
          }
          else if (inside < 6.5) {
            // coral skin: rows of tiny pores, each with its own light, on a ridged stem
            vec2 s6 = vUv * vec2(9.0, 7.0); s6.x += 0.5 * mod(floor(s6.y), 2.0); vec2 f6 = fract(s6) - 0.5; float w6 = h21(floor(s6));
            float pore = smoothstep(0.34, 0.08, length(f6 * vec2(1.0, 1.15)));
            pat = 0.50 + 0.30 * cos(vUv.x * 6.2832 * 9.0) * 0.5 + pore * (0.35 + 1.0 * w6);
            pat *= 0.75 + 0.5 * vn(vec2(vUv.x * 6.0, vUv.y * 4.0) + 3.0);
          }
          #ifdef SELF
            // a flame behind frosted glass: hot where you look straight through at it, amber round the rim
            float nv = abs(dot(N, V)); body = 0.34 + 0.62 * pow(nv, 2.0);
          #endif
          float amt = vShine * body * pat;
          float top = max(max(vBeam.r, vBeam.g), max(vBeam.b, 1e-4));
          // real glowing tissue is never one flat colour: deep and rich where it is
          // thick and dim, paler and slightly warmer toward the light inside
          vec3 pure = vBeam / top;
          vec3 rich = pure * mix(pure, vec3(1.0), 0.45) * 0.85;
          vec3 pale = mix(pure, vec3(1.0, 0.98, 0.95), 0.20);
          float cells = 0.78 + 0.44 * vn(vec2(vP.x + vP.z, vP.y) * 9.0 + vP.zx * 4.0);
          #ifdef SELF
            rich = pure * vec3(1.0, 0.52, 0.22);
          #endif
          vec3 inner = mix(rich, pale, smoothstep(0.10, 1.05, amt)) * top * amt * (0.9 + 0.5 * amt) * cells;
          // the hottest places wash toward white, the way real light does
          float hot = max(max(inner.r, inner.g), inner.b);
          inner = mix(inner, vec3(hot), smoothstep(0.7, 2.6, hot) * 0.55);
          c = c * (1.0 - 0.5 * min(vShine, 1.0)) + inner;
        }
        c = throughAir(c, vP, cameraPosition);
        c += (h21(gl_FragCoord.xy * 0.713) - 0.5) * 0.0025;
        gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
      }`,
  });
  return m;
}
