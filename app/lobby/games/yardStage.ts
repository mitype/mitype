// Plays the terrace games out in 3D: who holds what, the throw, the flight and
// what lies where. One Court for each game. Everything here follows from the
// shared game state, so every screen shows the same throw.

import * as THREE from 'three';
import type { LightField } from '../gardenBake';
import { CORNHOLE_BOARDS, GAME_AREAS, HORSESHOE_PITS } from '../gardenLayout';
import { FETCH, GRAB, RELEASE, REST, throwPose } from '../throwPose';
import { setThrower, throwerOf, type Thrower } from '../throwers';
import { gameOver, turnSeat, type TableState, type YardData } from './gameStore';
import {
  BAG, BALL_RADIUS, BOARD, CAN, SHOE, STAKE, STRIDE, THROW_SPOTS, bagPlace, boardTop, cansFor, letGo, shoePlace, throwBag, throwBall, throwShoe,
  type Bag, type Heard, type Shoe, type Sim, type YardKind,
} from './yardPhysics';
import { BAGS_EACH, SHOES_EACH, lying } from './yardRules';
import { Props, Shadows, bagParts, ballParts, canParts, shoeParts } from './yardProps';

const q0 = new THREE.Quaternion();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vx = new THREE.Vector3();
const HANDED = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

/** How long everyone looks at how it came to rest. */
const LINGER = 0.75;
const CHEER = 1.9;

interface Play { n: number; seat: number; id: string; t: number; sim: Sim; seen: number; /** Pong: the can it went in. */ can: number | null; good: boolean; before: Bag[] | Shoe[]; from: THREE.Vector3; fromQ: THREE.Quaternion; let: boolean }
/** What a court needs from outside each frame. */
export interface Outside {
  dt: number; camera: THREE.Vector3;
  /** Is this person still here? */
  here: (id: string) => boolean;
  heard: (h: Heard, x: number, y: number, z: number) => void;
  /** Where the player who is aiming on this screen looks. */
  aim: { x: number; y: number; z: number } | null;
}

export class Court {
  readonly props: Props;
  readonly shadows: Shadows;
  private play: Play | null = null;
  private last: number | null = null;
  /** The turn being got ready for, and how far along (seconds, from -FETCH to 0). */
  private hold = { key: '', t: -FETCH, wait: 0.2 };
  private cheer = { id: '', t: 0 };
  private readonly shown = new Set<string>();
  /** Pong: how far out of the way each can is (0 to 1), and where the ball is. */
  private readonly out = new Array<number>(12).fill(0);
  private readonly ballAt = { which: 0, x: 17.7, y: BALL_RADIUS, z: -10.4, q: new THREE.Quaternion(), can: -1, ox: 0, oz: 0 };
  /** Each hand, as the figure last told it. */
  private readonly hand = { ok: false, r: new THREE.Vector3(), rq: new THREE.Quaternion(), l: new THREE.Vector3(), lq: new THREE.Quaternion() };
  private busy = false;
  /** How long nobody has been playing (seconds). */
  private set = 0;
  private camera = new THREE.Vector3();
  /** For the cameras: seconds since it left the hand (-1: not in the air), and where it is. */
  readonly flying = { t: -1, x: 0, y: 0, z: 0, seat: 0, done: false };

  constructor(readonly kind: YardKind, field: LightField, surface: THREE.Material, shade: THREE.Material, low: boolean) {
    this.props = new Props(field, surface);
    const p = this.props;
    if (kind === 'pong') { for (let i = 0; i < 12; i++) p.add(canParts(low, i * 1.37)); p.add(ballParts(low)); p.add(ballParts(low)); }
    else if (kind === 'cornhole') for (let i = 0; i < 8; i++) p.add(bagParts(i < 4 ? '#c23a24' : '#2f7f8c', low));
    else for (let i = 0; i < 4; i++) p.add(shoeParts(i < 2 ? '#c2c8d2' : '#c98a4a', low));
    p.build();
    this.shadows = new Shadows(kind === 'pong' ? 14 : kind === 'cornhole' ? 8 : 4, shade);
  }

  /** Is a throw going on (and not yet over)? */
  get rolling() { return this.busy; }
  /** Ready to throw: it is in their hand. */
  get ready() { return !this.play && this.hold.t > GRAB; }

  update(table: TableState | undefined, o: Outside): void {
    const g = table?.game && table.game.kind === this.kind ? (table.game as YardData) : null;
    this.camera.copy(o.camera);
    const names = new Set<string>();
    if (!g || !table) {
      this.play = null; this.last = null; this.busy = false; this.hold.key = ''; this.flying.t = -1; this.cheer.id = '';
      // set out once, and then left alone
      if (this.set < 3) { this.scenery(o); this.set += o.dt; }
      this.settleThrowers(names, o.dt);
      return;
    }
    this.set = 0;
    // a throw nobody here has seen yet
    const n = g.toss?.n ?? 0;
    if (this.last === null) this.last = n;
    if (n !== this.last) {
      this.last = n;
      if (g.toss) this.begin(g, table); else { this.play = null; this.cheer.id = ''; this.flying.t = -1; }
    }
    if (this.play) this.step(this.play, table, g, names, o);
    if (!this.play) this.waiting(table, g, names, o);
    this.others(table, g, names, o);
    if (this.kind === 'pong') this.cans(g, o);
    this.settleThrowers(names, o.dt);
  }

  // --- the throw -------------------------------------------------------------------

  private begin(g: YardData, table: TableState) {
    const toss = g.toss;
    if (!toss) return;
    let sim: Sim; let can: number | null = null; let good = false; let before: Bag[] | Shoe[] = [];
    if (g.kind === 'pong' && g.toss) { const r = throwBall(toss.seat, toss.aim, g.toss.before, toss.someone); sim = r.sim; can = r.can; good = can !== null; }
    else if (g.kind === 'cornhole' && g.toss) { const r = throwBag(toss.seat, toss.aim, g.toss.before); sim = r.sim; before = g.toss.before; good = r.bags[r.bags.length - 1].on === 'hole'; }
    else if (g.kind === 'horseshoes' && g.toss) { const r = throwShoe(toss.seat, toss.aim, g.toss.before); sim = r.sim; before = g.toss.before; good = r.ringer; }
    else return;
    // if they are still fetching it, the throw begins when it is in their hand
    const ready = this.hold.key ? Math.min(0, this.hold.t) : 0;
    this.play = { n: toss.n, seat: toss.seat, id: table.players[toss.seat] ?? '', t: ready, sim, seen: 0, can, good, before, from: new THREE.Vector3(), fromQ: new THREE.Quaternion(), let: false };
    this.busy = true;
    this.flying.done = false;
  }

  private step(p: Play, table: TableState, g: YardData, names: Set<string>, o: Outside) {
    p.t += o.dt;
    const at = p.t - RELEASE[this.kind];
    const f = this.flying;
    f.seat = p.seat;
    const long = p.sim.count / 60;
    if (at >= 0 && !p.let) {
      p.let = true;
      if (this.hand.ok) { p.from.copy(this.held(va, qa)); p.fromQ.copy(qa); } else { p.from.set(...letGo(this.kind, p.seat)); p.fromQ.fromArray(p.sim.data, 3); }
      this.ballAt.which = 1 - this.ballAt.which; this.ballAt.can = -1;
    }
    if (p.let) this.flight(p, at, o);
    f.t = p.let ? at : -1;
    const over = p.let && at > long + (p.good ? LINGER * 1.35 : LINGER) && p.t > REST[this.kind] - 0.25;
    // the thrower
    const target = p.let ? f : this.target(p.seat);
    const taken = p.t > GRAB;
    this.pose(p.id, p.t, this.leftInHand(p.seat, p.before, taken ? 1 : 0) > 0, target, names, o);
    this.carried(p.seat, p.before, taken ? 1 : 0, taken && !p.let);
    if (over) {
      this.play = null; f.t = -1; f.done = true;
      this.hold = { key: '', t: -FETCH, wait: 0 };
      if (p.good || (gameOver(table) && g.s.winner !== null)) { this.cheer.id = g.s.winner !== null ? table.players[g.s.winner] ?? '' : p.id; this.cheer.t = CHEER; }
    }
  }

  private flight(p: Play, at: number, o: Outside) {
    const { sim } = p;
    const k = Math.min(sim.count - 1, at * 60); const i = Math.floor(k); const j = Math.min(sim.count - 1, i + 1); const u = k - i;
    const read = (obj: number, pos: THREE.Vector3, q: THREE.Quaternion) => {
      const a = (i * sim.objs + obj) * STRIDE; const b = (j * sim.objs + obj) * STRIDE; const d = sim.data;
      pos.set(d[a] + (d[b] - d[a]) * u, d[a + 1] + (d[b + 1] - d[a + 1]) * u, d[a + 2] + (d[b + 2] - d[a + 2]) * u);
      q.fromArray(d, a + 3).slerp(qb.fromArray(d, b + 3), u);
    };
    const flown = sim.objs - 1;
    read(flown, va, qa);
    // it leaves from exactly where the hand was, and slips into its own path
    const start = vb.fromArray(sim.data, flown * STRIDE);
    const off = Math.exp(-at * 8) * Math.max(0, 1 - at * 1.6);
    va.addScaledVector(vx.copy(p.from).sub(start), off);
    if (at < 0.22) qa.slerp(p.fromQ, 1 - ease(at / 0.22));
    this.flying.x = va.x; this.flying.y = va.y; this.flying.z = va.z;
    if (this.kind === 'pong') { const b = this.ballAt; b.x = va.x; b.y = va.y; b.z = va.z; b.q.copy(qa); this.ball(); if (p.can !== null && at > sim.count / 60) { const c = cansFor(p.seat)[p.can]; b.can = p.seat * 6 + p.can; b.ox = va.x - c.x; b.oz = va.z - c.z; } }
    else if (this.kind === 'cornhole') {
      this.bag(this.propOf(p.seat, p.before, p.before.length), va, qa);
      for (let n = 0; n < flown; n++) { read(n, va, qa); this.bag(this.propOf(p.before[n].seat, p.before, n), va, qa); }
    } else {
      this.shoe(this.propOf(p.seat, p.before, p.before.length), va, qa);
      (p.before as Shoe[]).forEach((s, n) => { const w = shoePlace(s); this.shoe(this.propOf(s.seat, p.before, n), vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); });
    }
    while (p.seen < sim.heard.length && sim.heard[p.seen].t <= at) { o.heard(sim.heard[p.seen], this.flying.x, this.flying.y, this.flying.z); p.seen++; }
  }

  // --- between throws ----------------------------------------------------------------

  private waiting(table: TableState, g: YardData, names: Set<string>, o: Outside) {
    const h = this.hold;
    if (this.cheer.id) { this.cheer.t -= o.dt; if (this.cheer.t <= 0) this.cheer.id = ''; }
    const over = gameOver(table);
    const seat = turnSeat(table);
    const id = over ? '' : table.players[seat] ?? '';
    const key = id ? `${id}:${seat}:${g.toss?.n ?? 0}` : '';
    if (key !== h.key) { h.key = key; h.t = -FETCH; h.wait = 0.1; }
    // (someone who has just scored enjoys it before the next one)
    const enjoying = this.cheer.id !== '' && this.cheer.id === id;
    this.busy = enjoying;
    const lies = this.lies(g);
    if (!id || !o.here(id)) { this.resting(lies); return; }
    if (!enjoying) { if (h.wait > 0) h.wait -= o.dt; else h.t = Math.min(0, h.t + o.dt); }
    const fresh = 'clear' in g.s && g.s.clear;
    // what the last round left lying is gathered up as the next begins
    const list = fresh && h.t > -FETCH ? [] : lies;
    this.resting(list);
    if (!enjoying) {
      this.pose(id, h.t, this.leftInHand(seat, fresh ? [] : lies, 1) > 0, o.aim ?? this.target(seat), names, o, h.t);
      if (!(fresh && h.t <= -FETCH)) this.carried(seat, list, h.t > GRAB ? 1 : 0, h.t > GRAB);
    }
  }

  /** The player whose turn it is not: standing with theirs in hand. */
  private others(table: TableState, g: YardData, names: Set<string>, o: Outside) {
    if (this.kind === 'pong' || g.s.players < 2) return;
    const now = this.play ? this.play.seat : gameOver(table) ? -1 : turnSeat(table);
    const seat = 1 - now;
    if (now < 0) return;
    const id = table.players[seat] ?? '';
    if (!id || !o.here(id) || names.has(id) || this.cheer.id === id) return;
    const fresh = 'clear' in g.s && g.s.clear && !this.play;
    const list = this.play ? this.play.before : fresh ? [] : this.lies(g);
    if (fresh && this.hold.t <= -FETCH) return;
    const left = this.leftInHand(seat, list, 0);
    if (!left) return;
    this.pose(id, -FETCH, true, this.play && this.flying.t >= 0 ? this.flying : this.target(seat), names, o);
    this.carried(seat, list, 0, false);
  }

  private lies(g: YardData): Bag[] | Shoe[] { return g.kind === 'cornhole' ? g.s.bags : g.kind === 'horseshoes' ? g.s.shoes : []; }
  private each() { return this.kind === 'cornhole' ? BAGS_EACH : SHOES_EACH; }
  /** Which bag or shoe is the one at `n` in the list. */
  private propOf(seat: number, list: ReadonlyArray<{ seat: number }>, n: number) {
    let k = 0;
    for (let i = 0; i < n && i < list.length; i++) if (list[i].seat === seat) k++;
    return seat * this.each() + Math.min(this.each() - 1, k);
  }
  /** How many are still to throw, besides `using` in the throwing hand. */
  private leftInHand(seat: number, list: ReadonlyArray<{ seat: number }>, using: number) {
    if (this.kind === 'pong') return 0;
    return Math.max(0, this.each() - list.filter((b) => b.seat === seat).length - using);
  }

  private resting(list: Bag[] | Shoe[]) {
    if (this.kind === 'pong') { this.ball(); return; }
    list.forEach((b, n) => {
      const i = this.propOf(b.seat, list, n);
      if (this.kind === 'cornhole') { const w = bagPlace(b as Bag); this.bag(i, vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); }
      else { const w = shoePlace(b as Shoe); this.shoe(i, vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); }
    });
  }

  /** The one in the throwing hand, and the rest in the other. */
  private carried(seat: number, list: ReadonlyArray<{ seat: number }>, using: number, inRight: boolean) {
    const who = this.players[seat];
    const t = who ? throwerOf(who) : null;
    if (!t) return;
    const gone = list.filter((b) => b.seat === seat).length;
    const first = seat * this.each() + gone;
    const end = (seat + 1) * this.each();
    const next = 12 + (1 - this.ballAt.which);
    t.held = (r, rq, l, lq) => {
      if (inRight) { const h = this.hand; h.ok = true; h.r.copy(r); h.rq.copy(rq); h.l.copy(l); h.lq.copy(lq); }
      if (this.kind === 'pong') {
        if (!inRight) return;
        this.held(va, qa);
        this.props.place(next, va.x, va.y, va.z, qa, this.camera);
        this.shadows.set(next, va.x, 0.008, va.z, 0.17);
        return;
      }
      if (inRight && first < end) { this.held(va, qa); if (this.kind === 'cornhole') this.bag(first, va, qa); else this.shoe(first, va, qa); }
      // a neat stack on the palm
      const up = vx.set(0, 1, 0).applyQuaternion(lq);
      for (let i = first + using, k = 0; i < end; i++, k++) {
        if (this.kind === 'cornhole') { vb.copy(l).addScaledVector(up, 0.028 + k * BAG.thick * 0.86); qb.setFromAxisAngle(va.set(0, 1, 0), 0.12 * k); this.bag(i, vb, qa.copy(lq).multiply(qb)); }
        else { vb.copy(l).addScaledVector(up, 0.022 + k * 0.022); this.shoe(i, vb, qa.copy(lq).multiply(HANDED)); }
      }
    };
  }

  /** Where the thing in the throwing hand is: resting on the palm. */
  private held(at: THREE.Vector3, q: THREE.Quaternion): THREE.Vector3 {
    const h = this.hand;
    const palm = vx.set(0, 1, 0).applyQuaternion(h.rq);
    at.copy(h.r);
    if (this.kind === 'pong') { q.copy(h.rq); return at.addScaledVector(palm, BALL_RADIUS + 0.02); }
    if (this.kind === 'cornhole') { q.copy(h.rq); return at.addScaledVector(palm, 0.03).addScaledVector(vb.set(0, 0, 1).applyQuaternion(h.rq), 0.02); }
    // held by one side, open end turned inward
    q.copy(h.rq).multiply(HANDED);
    return at.addScaledVector(palm, 0.016).addScaledVector(vb.set(0, 0, 1).applyQuaternion(h.rq), SHOE.a * 0.75);
  }

  private players: string[] = [];
  private pose(id: string, t: number, carrying: boolean, eyes: { x: number; y: number; z: number }, names: Set<string>, o: Outside, holding = 1) {
    if (!id) return;
    names.add(id);
    this.shown.add(id);
    const was = throwerOf(id);
    const p = throwPose(this.kind, t, carrying);
    // while they wait to throw: breathing, and a small swing of the arm to feel the weight
    if (holding >= 0 && holding < 0.001 && t === 0) {
      this.idle += o.dt;
      const w = Math.sin(this.idle * 1.9); const b = Math.sin(this.idle * 1.1);
      p.up += b * 0.0025; p.lean += b * 0.01;
      if (this.kind === 'pong') p.hand[1] += w * 0.018; else { p.hand[1] += w * 0.05; p.hand[2] += w * 0.02; }
    }
    const k = was ? was.k + (1 - was.k) * Math.min(1, o.dt * 7) : Math.min(1, o.dt * 7);
    const look = was?.eyes ?? { x: eyes.x, y: eyes.y, z: eyes.z };
    const e = Math.min(1, o.dt * 10);
    look.x += (eyes.x - look.x) * e; look.y += (eyes.y - look.y) * e; look.z += (eyes.z - look.z) * e;
    // (the same object all along: whichever is drawn first this frame, they agree)
    const now = { pose: p, k: k > 0.995 ? 1 : k, eyes: look, gesture: 0, held: was?.held ?? null };
    setThrower(id, was ? Object.assign(was, now) : now);
  }
  private idle = 0;

  /** Anyone no longer posed lets their arms down, and may cheer. */
  private settleThrowers(names: Set<string>, dt: number) {
    if (this.cheer.id && !names.has(this.cheer.id)) this.shown.add(this.cheer.id);
    for (const id of this.shown) {
      if (names.has(id)) continue;
      const t: Thrower | null = throwerOf(id);
      const cheering = this.cheer.id === id;
      const k = t ? t.k - t.k * Math.min(1, dt * 6) : 0;
      if (k < 0.01 && !cheering) { setThrower(id, null); this.shown.delete(id); continue; }
      setThrower(id, { pose: t?.pose ?? throwPose(this.kind, -FETCH, false), k: k < 0.01 ? 0 : k, eyes: t?.eyes ?? { x: 0, y: 1, z: 0 }, gesture: cheering ? 3 : 0, held: null });
    }
  }

  setPlayers(p: string[]) { this.players = p; }

  private target(seat: number): { x: number; y: number; z: number } {
    if (this.kind === 'pong') { const c = cansFor(seat)[4]; return { x: c.x, y: CAN.top, z: c.z }; }
    if (this.kind === 'cornhole') return { x: CORNHOLE_BOARDS[0].x, y: 0.3, z: CORNHOLE_BOARDS[0].z };
    return { x: STAKE.x, y: 0.3, z: STAKE.z };
  }

  // --- drawing one of each -----------------------------------------------------------

  private ball() {
    const b = this.ballAt;
    if (b.can < 0) this.drop(12 + b.which, b.x, b.y, b.z, b.q);
  }
  private drop(i: number, x: number, y: number, z: number, q: THREE.Quaternion) {
    this.props.place(i, x, y, z, q, this.camera);
    this.shadows.set(i, x, 0.008, z, 0.15 + Math.min(0.2, (y - BALL_RADIUS) * 0.06));
  }
  private bag(i: number, p: THREE.Vector3, q: THREE.Quaternion) {
    this.props.place(i, p.x, p.y, p.z, q, this.camera);
    const b = CORNHOLE_BOARDS;
    for (const [n, c] of b.entries()) {
      if (Math.abs(p.x - c.x) < BOARD.w && Math.abs(p.z - c.z) < BOARD.l * 0.97 && p.y > 0.12) {
        const s = Math.tan(BOARD.tilt) * (n ? -1 : 1);
        const top = n ? BOARD.y + ((p.z - c.z) / Math.cos(BOARD.tilt)) * Math.sin(BOARD.tilt) : boardTop(p.z);
        this.shadows.set(i, p.x, top + 0.004, p.z, 0.10 + Math.min(0.12, Math.max(0, p.y - top) * 0.06), s);
        return;
      }
    }
    this.shadows.set(i, p.x, 0.012, p.z, 0.11 + Math.min(0.12, p.y * 0.06));
  }
  private shoe(i: number, p: THREE.Vector3, q: THREE.Quaternion) {
    this.props.place(i, p.x, p.y, p.z, q, this.camera);
    this.shadows.set(i, p.x, 0.014, p.z, 0.125 + Math.min(0.12, p.y * 0.06));
  }

  /** Pong: cans that have been scored on are carried off to the side, ball and all. */
  private cans(g: YardData, o: Outside) {
    if (g.kind !== 'pong') return;
    for (let seat = 0; seat < 2; seat++) cansFor(seat).forEach((c, k) => {
      const i = seat * 6 + k;
      const scored = g.s.cans[seat] ? !g.s.cans[seat][k] : false;
      const still = !!this.play && this.play.seat === seat && this.play.can === k;
      const want = scored && !still ? 1 : 0;
      this.out[i] = Math.min(1, Math.max(0, this.out[i] + (want ? 1 : -1) * (o.dt / 1.15)));
      this.can(i, c.x, c.z);
    });
  }
  private can(i: number, x: number, z: number) {
    const k = this.out[i];
    // a tidy row along the edge of the lawn, on that side
    const far = i < 6;
    const side = 14.35; const row = far ? GAME_AREAS.pong.z0 + 0.3 + (i % 6) * 0.66 : GAME_AREAS.pong.z1 - 0.3 - (i % 6) * 0.66;
    const u = ease(k);
    const px = x + (side - x) * u; const pz = z + (row - z) * u;
    const y = Math.sin(Math.PI * Math.min(1, k * 1.02)) * 0.62;
    qa.setFromAxisAngle(vx.set(0, 0, 1), Math.sin(Math.PI * u) * 0.14);
    this.props.place(i, px, Math.max(0, y), pz, qa);
    this.shadows.set(i, px, 0.007, pz, 0.45 + 0.06 * y);
    const b = this.ballAt;
    if (b.can === i) {
      b.y = Math.max(0, y) + CAN.floor + BALL_RADIUS;
      this.drop(12 + b.which, px + b.ox, b.y, pz + b.oz, b.q);
    }
  }

  /** Nobody playing: everything set out, waiting. */
  private scenery(o: Outside) {
    if (this.kind === 'pong') {
      for (let seat = 0; seat < 2; seat++) cansFor(seat).forEach((c, k) => { const i = seat * 6 + k; this.out[i] = Math.max(0, this.out[i] - o.dt / 1.15); this.can(i, c.x, c.z); });
      const b = this.ballAt;
      Object.assign(b, { x: 17.7, y: BALL_RADIUS, z: -10.4, can: -1 });
      b.q.copy(q0);
      this.ball();
      this.props.hide(12 + (1 - b.which)); this.shadows.set(12 + (1 - b.which), 0, -50, 0, 0.1);
      return;
    }
    if (this.kind === 'cornhole') {
      CORNHOLE_BOARDS.forEach((b, n) => {
        for (let i = 0; i < 4; i++) {
          const s = n ? -1 : 1; const yaw = [0.4, 1.9, 0.8, 2.6][i] + n;
          const z = b.z + s * [0.1, 0.36, 0.55, 0.86][i]; const x = b.x + s * [-0.12, 0.09, 0.66, 0.58][i];
          const on = i < 2;
          const w = bagPlace({ seat: n, x, z, yaw, on: on && !n ? 'board' : 'ground', up: 0 });
          if (on && n) { w.y = BOARD.y + ((z - b.z) / Math.cos(BOARD.tilt)) * Math.sin(BOARD.tilt) + BAG.thick / 2; qa.setFromAxisAngle(vx.set(1, 0, 0), -BOARD.tilt).multiply(qb.setFromAxisAngle(vb.set(0, 1, 0), yaw)); } else qa.fromArray(w.q);
          this.bag((1 - n) * 4 + i, vb.set(w.x, w.y, w.z), qa);
        }
      });
      return;
    }
    const lie: Shoe[] = [
      { seat: 0, x: HORSESHOE_PITS[1].x + 0.02, z: HORSESHOE_PITS[1].z + 0.05, yaw: 0.4, up: 0 }, { seat: 0, x: HORSESHOE_PITS[1].x - 0.42, z: HORSESHOE_PITS[1].z - 0.24, yaw: 1.9, up: 0 },
      { seat: 1, x: STAKE.x + 0.015, z: STAKE.z + 0.045, yaw: 0.2, up: 0 }, { seat: 1, x: STAKE.x + 0.36, z: STAKE.z + 0.33, yaw: 4.1, up: 0 },
    ];
    lie.forEach((s, i) => { const w = shoePlace(s); this.shoe(i, vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); });
  }

  /** Bags or shoes nobody is using in this game (someone playing alone): laid by the near end. */
  spare(on: boolean) {
    if (!on || this.kind === 'pong') return;
    for (let k = 0; k < this.each(); k++) {
      const i = this.each() + k;
      if (this.kind === 'cornhole') { const w = bagPlace({ seat: 1, x: 26.05 + (k % 2) * 0.05, z: -11.7, yaw: k * 0.3, on: 'ground', up: k }); this.bag(i, vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); }
      else { const w = shoePlace({ seat: 1, x: STAKE.x + 0.8, z: HORSESHOE_PITS[1].z + 0.62 + k * 0.06, yaw: 1 + k, up: k }); this.shoe(i, vb.set(w.x, w.y, w.z), qa.fromArray(w.q)); }
    }
  }

  dispose() {
    this.props.dispose(); this.shadows.dispose();
    for (const id of this.shown) setThrower(id, null);
  }
}

/** Where a player's body is, for the figure. */
export const spotOf = (kind: YardKind, seat: number) => THROW_SPOTS[kind][seat] ?? THROW_SPOTS[kind][0];
export { lying };
