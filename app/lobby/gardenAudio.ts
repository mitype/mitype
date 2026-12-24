// The sound of being outside: crickets, a light breeze, the crackle of the
// fire when you are near it, your own footsteps, and a soft chime when a wish
// lantern is lit. All of it is made here in code, so there is nothing to
// download. DJ Neo's music comes through the doorway and fades with distance
// (see musicOutside and LobbyMusic.setPlace).
//
// Follows the same rules as the music: starts on a tap, pauses while the app
// is hidden, and obeys the volume and mute in the music panel.

import { onUserGesture, wakeContext } from './audioUnlock';
import { DECK, FIRE } from './gardenLayout';
import { clamp, isOutside, seededRandom } from './lobbyMath';

export interface Place { level: number; cutoff: number }

/** How the club's music sounds from where you stand: full inside, softer and rounder the farther out you go. */
export function musicOutside(x: number, z: number): Place {
  if (!isOutside(x)) return { level: 1, cutoff: 20000 };
  // distance from the speakers either side of the door
  const d = Math.hypot(x - 12, Math.max(0, Math.abs(z) - 1.4));
  return { level: 0.62 * Math.exp(-d / 9.5), cutoff: clamp(9000 * Math.exp(-d / 7), 900, 9000) };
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

/** One footstep: a soft heel and a brush of the sole. Stone is firmer, grass is a rustle. */
function footstep(ctx: AudioContext, grass: boolean, seed: number): AudioBuffer {
  const n = Math.floor(RATE * (grass ? 0.17 : 0.13));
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
      : Math.sin(2 * Math.PI * (82 - 180 * t) * t) * 0.55 * Math.exp(-t * 60) + low * 0.9 * Math.exp(-t * 44) + (mid - low) * 0.12 * Math.exp(-Math.pow((t - 0.045) * 46, 2));
  }
  return b;
}

export class GardenSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private fire: GainNode | null = null;
  private steps: { stone: AudioBuffer[]; grass: AudioBuffer[] } | null = null;
  private readonly stopListening: () => void;
  private walked = 0;
  private last: { x: number; z: number } | null = null;
  private count = 0;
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
      stone: [1, 2, 3, 4].map((s) => footstep(ctx, false, s)),
      grass: [5, 6, 7, 8].map((s) => footstep(ctx, true, s)),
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
    // jumps (sitting down, arriving) are not steps
    if (!outside || moved > 1.2) { this.walked = 0; return; }
    this.walked += moved;
    const speed = dt > 0 ? moved / dt : 0;
    const stride = speed > 2.6 ? 1.15 : 0.74;
    if (this.walked > stride) {
      this.walked = 0;
      const onLawn = x < 19.3 && z < -1.5 && !(x < 15.2 && z > -3.2);
      this.play(onLawn ? 'grass' : 'stone', (speed > 2.6 ? 0.5 : 0.32) * (x > DECK.x0 && z < DECK.z1 ? 1.1 : 1));
    }
  }

  private play(kind: 'stone' | 'grass', volume: number) {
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
