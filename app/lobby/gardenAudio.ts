// The sound of being outside: crickets, a light breeze, the crackle of the
// fire when you are near it, your own footsteps, and a soft chime when a wish
// lantern is lit. All of it is made here in code, so there is nothing to
// download. DJ Neo's music comes through the doorway and fades with distance
// (see musicOutside and LobbyMusic.setPlace).
//
// Follows the same rules as the music: starts on a tap, pauses while the app
// is hidden, and obeys the volume and mute in the music panel.

import { onUserGesture, wakeContext } from './audioUnlock';
import { FIRE, underfoot } from './gardenLayout';
import { clamp, isOutside, seededRandom } from './lobbyMath';
import { inCanoe, inForest, walkDistance } from './forestPath';
import { FALLS, UNDERPASSES, RIVER_LINE, shore } from './forestLayout';

export interface Place { level: number; cutoff: number }

/** How the club's music sounds from where you stand: full inside, softer and rounder the farther out you go. */
export function musicOutside(x: number, z: number): Place {
  if (!isOutside(x)) return { level: 1, cutoff: 20000 };
  // distance from the speakers either side of the door
  const d = Math.hypot(x - 12, Math.max(0, Math.abs(z) - 1.4));
  // past the gate it thins out, and by the first glowing plants it is gone
  const lost = inForest(x, z) ? clamp(1 - (z - 12) / 11, 0, 1) : 1;
  return { level: 0.62 * Math.exp(-d / 9.5) * lost, cutoff: clamp(9000 * Math.exp(-d / 7), 900, 9000) };
}

const RATE = 22050;

/** A few crickets at different distances, each with its own pitch and pace (10 seconds, loops cleanly). */
function crickets(ctx: AudioContext): AudioBuffer {
  const seconds = 10;
  const b = ctx.createBuffer(2, RATE * seconds, RATE);
  const L = b.getChannelData(0);
  const R = b.getChannelData(1);
  const rand = seededRandom(91);
  const singers = [
    { f: 4350, every: 0.8, pulses: 3, vol: 0.12, pan: 0.2 }, { f: 4720, every: 1.0, pulses: 4, vol: 0.07, pan: 0.85 },
    { f: 4100, every: 1.25, pulses: 3, vol: 0.08, pan: 0.62 }, { f: 5050, every: 0.625, pulses: 2, vol: 0.04, pan: 0.05 },
  ];
  for (const s of singers) {
    const n = Math.round(seconds / s.every);
    let rest = 0;
    for (let c = 0; c < n; c++) {
      // now and then one goes quiet for a moment
      if (rest > 0) { rest--; continue; }
      if (rand() < 0.07) rest = 2 + Math.floor(rand() * 3);
      const t0 = c * s.every + rand() * 0.04;
      for (let p = 0; p < s.pulses; p++) {
        const start = Math.floor((t0 + p * 0.036) * RATE);
        const len = Math.floor(0.024 * RATE);
        for (let i = 0; i < len; i++) {
          const at = start + i;
          if (at >= L.length) break;
          const env = Math.pow(Math.sin((Math.PI * i) / len), 1.6) * (0.7 + 0.15 * p);
          const v = Math.sin((2 * Math.PI * s.f * i) / RATE + 0.35 * Math.sin((2 * Math.PI * 190 * i) / RATE)) * env * s.vol;
          L[at] += v * Math.cos(s.pan * 1.57);
          R[at] += v * Math.sin(s.pan * 1.57);
        }
      }
    }
  }
  return b;
}

/** Wind moving through leaves (12 seconds, ends blended so the loop has no seam). */
function breeze(ctx: AudioContext): AudioBuffer {
  const seconds = 12;
  const fade = RATE;
  const n = RATE * seconds;
  const b = ctx.createBuffer(2, n, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const rand = seededRandom(17 + ch);
    const raw = new Float32Array(n + fade);
    let slow = 0;
    let mid = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = rand() * 2 - 1;
      slow += (w - slow) * 0.045;
      mid += (w - mid) * 0.22;
      raw[i] = slow * 0.85 + (mid - slow) * 0.16;
    }
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const gust = 0.55 + 0.25 * Math.sin(t * 6.283 + ch) + 0.2 * Math.sin(t * 6.283 * 3 + 1.3);
      const k = i < fade ? i / fade : 1;
      d[i] = (raw[i] * k + (i < fade ? raw[n + i] * (1 - k) : 0)) * gust * 0.5;
    }
  }
  return b;
}

/** A small fire: a low breath with snaps and ticks (7 seconds). */
function crackle(ctx: AudioContext): AudioBuffer {
  const n = RATE * 7;
  const b = ctx.createBuffer(1, n, RATE);
  const d = b.getChannelData(0);
  const rand = seededRandom(5);
  let low = 0;
  for (let i = 0; i < n; i++) {
    low += (rand() * 2 - 1 - low) * 0.02;
    d[i] = low * 0.5 * Math.sin((Math.PI * i) / n + 0.3);
  }
  for (let k = 0; k < 95; k++) {
    const at = Math.floor(rand() * (n - 1500));
    const vol = Math.pow(rand(), 3) * 0.5 + 0.03;
    const len = 60 + Math.floor(rand() * 420);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const w = rand() * 2 - 1;
      d[at + i] += (w - prev * 0.6) * vol * Math.exp((-6 * i) / len);
      prev = w;
    }
  }
  return b;
}

/** Water moving over stones: a low murmur with small bright bubbles in it (9 seconds, no seam). */
function murmur(ctx: AudioContext): AudioBuffer {
  const n = RATE * 9;
  const fade = RATE;
  const b = ctx.createBuffer(2, n, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const rand = seededRandom(301 + ch);
    const raw = new Float32Array(n + fade);
    let a = 0; let c = 0;
    for (let i = 0; i < raw.length; i++) { const w = rand() * 2 - 1; a += (w - a) * 0.05; c += (w - c) * 0.17; raw[i] = (c - a) * 0.30 * (0.75 + 0.25 * Math.sin(i / 5200 + ch * 2)); }
    for (let k = 0; k < 130; k++) {
      const at = Math.floor(rand() * (n - 3000)); const f = 420 + rand() * 1300; const len = 500 + Math.floor(rand() * 1600); const v = 0.012 + 0.05 * rand() * rand();
      for (let i = 0; i < len; i++) { const t = i / RATE; raw[at + i] += Math.sin(6.283 * (f + 900 * t) * t) * v * Math.sin((Math.PI * i) / len) * Math.exp((-2.5 * i) / len); }
    }
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) { const k = i < fade ? i / fade : 1; d[i] = raw[i] * k + (i < fade ? raw[n + i] * (1 - k) : 0); }
  }
  return b;
}

/** A waterfall: a deep, wide rush (8 seconds, no seam). */
function rush(ctx: AudioContext): AudioBuffer {
  const n = RATE * 8;
  const fade = RATE;
  const b = ctx.createBuffer(2, n, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const rand = seededRandom(331 + ch);
    const raw = new Float32Array(n + fade);
    let a = 0; let c = 0; let e = 0;
    for (let i = 0; i < raw.length; i++) { const w = rand() * 2 - 1; a += (w - a) * 0.018; c += (w - c) * 0.10; e += (w - e) * 0.42; raw[i] = a * 1.5 + c * 0.42 + (e - c) * 0.13; }
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) { const k = i < fade ? i / fade : 1; d[i] = (raw[i] * Math.sqrt(k) + (i < fade ? raw[n + i] * Math.sqrt(1 - k) : 0)) * 0.55; }
  }
  return b;
}

/** Notes of the forest: a slow scale with no wrong turns in it. */
const NOTES = [293.66, 329.63, 440, 493.88, 587.33, 659.25, 880, 987.77];
const CAVE = RIVER_LINE.slice(UNDERPASSES[1].from, UNDERPASSES[1].to + 1);

/** One footstep: a soft heel and a brush of the sole. Stone is firmer, grass is a rustle. */
function footstep(ctx: AudioContext, kind: 'stone' | 'grass' | 'wood', seed: number): AudioBuffer {
  const grass = kind === 'grass';
  const wood = kind === 'wood';
  const n = Math.floor(RATE * (grass ? 0.17 : wood ? 0.2 : 0.13));
  const b = ctx.createBuffer(1, n, RATE);
  const d = b.getChannelData(0);
  const rand = seededRandom(seed);
  let low = 0;
  let mid = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const w = rand() * 2 - 1;
    low += (w - low) * 0.09;
    mid += (w - mid) * 0.4;
    d[i] = grass
      ? (mid - low) * 0.34 * Math.sin((Math.PI * i) / n) * (0.6 + 0.4 * rand())
      : wood
        // a hollow knock, the board's own note, and a brush of the sole
        ? Math.sin(2 * Math.PI * (118 + seed * 5) * t) * 0.42 * Math.exp(-t * 34) + Math.sin(2 * Math.PI * (263 + seed * 9) * t) * 0.13 * Math.exp(-t * 52) + low * 0.7 * Math.exp(-t * 40) + (mid - low) * 0.09 * Math.exp(-Math.pow((t - 0.06) * 38, 2))
      : Math.sin(2 * Math.PI * (82 - 180 * t) * t) * 0.55 * Math.exp(-t * 60) + low * 0.9 * Math.exp(-t * 44) + (mid - low) * 0.12 * Math.exp(-Math.pow((t - 0.045) * 46, 2));
  }
  return b;
}

export class GardenSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private fire: GainNode | null = null;
  private steps: { stone: AudioBuffer[]; grass: AudioBuffer[]; wood: AudioBuffer[] } | null = null;
  private readonly stopListening: () => void;
  private walked = 0;
  private last: { x: number; z: number } | null = null;
  private count = 0;
  private wild: { river: GainNode; falls: GainNode; echo: DelayNode; next: number } | null = null;
  private insideFor = 0;
  private loud = 0;

  constructor() {
    this.stopListening = onUserGesture(() => this.unlock());
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private readonly onVisible = () => {
    if (!this.ctx) return;
    if (document.visibilityState === 'hidden') void this.ctx.suspend().catch(() => {});
    else if (this.insideFor < 4) void this.ctx.resume().catch(() => {});
  };

  private unlock() {
    if (this.ctx) { if (this.insideFor < 4) wakeContext(this.ctx); return; }
    const ctx = wakeContext(null);
    if (!ctx) return;
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(ctx.destination);
    this.loop(crickets(ctx), 0.55, this.out);
    this.loop(breeze(ctx), 0.6, this.out);
    this.fire = ctx.createGain();
    this.fire.gain.value = 0;
    this.fire.connect(this.out);
    this.loop(crackle(ctx), 1, this.fire);
    this.steps = {
      stone: [1, 2, 3, 4].map((s) => footstep(ctx, 'stone', s)),
      grass: [5, 6, 7, 8].map((s) => footstep(ctx, 'grass', s)),
      wood: [1, 2, 3, 4].map((s) => footstep(ctx, 'wood', s)),
    };
  }

  private loop(buffer: AudioBuffer, volume: number, to: AudioNode) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(to);
    src.start();
  }

  /** Call often: where you are, and how loud sound should be (0 to 1). */
  update(x: number, z: number, volume: number, dt: number) {
    const ctx = this.ctx;
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.last = { x, z };
    if (!ctx || !this.out || !this.fire) return;
    const outside = isOutside(x);
    this.insideFor = outside || x > 10 ? 0 : this.insideFor + dt;
    // a few seconds back inside: let the sound engine rest
    if (this.insideFor > 4) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); return; }
    if (ctx.state === 'suspended' && document.visibilityState !== 'hidden') void ctx.resume().catch(() => {});
    // the night comes in at the doorway and is all around you a few steps out
    this.loud = volume * clamp((x - 10.6) / 4.5, 0, 1);
    this.out.gain.setTargetAtTime(this.loud, ctx.currentTime, 0.25);
    const d = Math.hypot(x - FIRE.x, z - FIRE.z);
    this.fire.gain.setTargetAtTime(0.85 * Math.exp(-d / 2.4), ctx.currentTime, 0.2);
    this.forestSound(x, z, dt);
    // jumps (sitting down, arriving) are not steps, and neither is a canoe ride
    if (!outside || moved > 1.2 || inCanoe(x, z)) { this.walked = 0; return; }
    this.walked += moved;
    const speed = dt > 0 ? moved / dt : 0;
    const stride = speed > 2.6 ? 1.15 : 0.74;
    if (this.walked > stride) {
      this.walked = 0;
      this.play(underfoot(x, z), speed > 2.6 ? 0.5 : 0.32);
    }
  }

  /** The river, the falls and the forest's own notes. Made the first time you go through the gate. */
  private forestSound(x: number, z: number, dt: number) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const inside = inForest(x, z);
    if (!inside && !this.wild) return;
    if (!this.wild) {
      const make = (b: AudioBuffer) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(out); this.loop(b, 1, g); return g; };
      const echo = ctx.createDelay(1);
      echo.delayTime.value = 0.41;
      const back = ctx.createGain();
      back.gain.value = 0.46;
      echo.connect(back); back.connect(echo); echo.connect(out);
      this.wild = { river: make(murmur(ctx)), falls: make(rush(ctx)), echo, next: 2 };
    }
    const w = this.wild;
    const to = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, ctx.currentTime, 0.5);
    if (!inside) { to(w.river, 0); to(w.falls, 0); return; }
    to(w.river, 0.85 * Math.exp(-Math.max(0, shore(x, z)) / 6));
    let near = 0;
    for (const f of FALLS) near = Math.max(near, f.w * 0.24 * Math.exp(-Math.max(0, Math.hypot(f.x - x, f.z - z) - 3) / 8.5));
    // the two falls at the way out of the cave
    const door = CAVE[CAVE.length - 1];
    near = Math.max(near, 0.55 * Math.exp(-Math.hypot(door.x - x, door.z - z) / 5));
    to(w.falls, Math.min(1, near));
    w.next -= dt;
    if (w.next > 0 || (!inCanoe(x, z) && walkDistance(x, z).s < 22)) return;
    const cave = CAVE.some((p) => Math.hypot(p.x - x, p.z - z) < 4);
    this.count++;
    const r = seededRandom(this.count * 97 + 5);
    w.next = cave ? 0.7 + r() * 1.6 : 3.5 + r() * 6;
    const f = cave ? 900 + r() * 1500 : NOTES[Math.floor(r() * NOTES.length)];
    const pan = ctx.createStereoPanner();
    pan.pan.value = r() * 1.6 - 0.8;
    pan.connect(out);
    pan.connect(w.echo);
    const t = ctx.currentTime + 0.03;
    // a drip in the cave; elsewhere, something like a glass bell a long way off
    for (const [k, v, long] of (cave ? [[1, 0.05, 0.16]] : [[1, 0.040, 3.4], [2.76, 0.009, 1.6], [0.5, 0.016, 4.2]]) as Array<[number, number, number]>) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f * k, t);
      if (cave) o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.05);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + (cave ? 0.004 : 0.05));
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      o.connect(g); g.connect(pan);
      o.start(t); o.stop(t + long + 0.05);
    }
  }

  private play(kind: 'stone' | 'grass' | 'wood', volume: number) {
    const { ctx, out, steps } = this;
    if (!ctx || !out || !steps) return;
    const src = ctx.createBufferSource();
    this.count++;
    src.buffer = steps[kind][this.count % 4];
    src.playbackRate.value = 0.93 + ((this.count * 37) % 14) / 100;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(out);
    src.start();
  }

  /** The hush of a flame catching, then three small warm notes as the lantern lifts. */
  wish() {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const n = Math.floor(RATE * 1.1);
    const b = ctx.createBuffer(1, n, RATE);
    const d = b.getChannelData(0);
    const rand = seededRandom(this.count + 3);
    let low = 0;
    for (let i = 0; i < n; i++) { low += (rand() * 2 - 1 - low) * 0.12; d[i] = low * Math.pow(Math.sin((Math.PI * i) / n), 1.5) * 0.7; }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(out);
    src.start(t + 0.25);
    [523.25, 659.25, 987.77].forEach((f, i) => {
      const at = t + 2.3 + i * 0.24;
      for (const [k, v] of [[1, 0.075], [2.01, 0.02], [3.98, 0.007]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f * k;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(v, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 2.6 / k);
        o.connect(g);
        g.connect(out);
        o.start(at);
        o.stop(at + 2.7);
      }
    });
  }

  dispose() {
    this.stopListening();
    document.removeEventListener('visibilitychange', this.onVisible);
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

/** The garden's sound while the terrace is loaded (the wish button plays its chime through it). */
export const gardenSound: { current: GardenSound | null } = { current: null };
