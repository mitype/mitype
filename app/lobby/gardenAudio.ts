// The sound of being outside. Real recordings: a cricket now and then, the
// crackle of the fire, a night forest beyond the gate with owls, frogs and
// something far off that sings, water once you are in a canoe, and your own
// footsteps. DJ Neo's music comes through the doorway and is heard, fainter
// and rounder, everywhere on the terrace (musicOutside and LobbyMusic.setPlace).
//
// The recordings are fetched only once someone steps outside (about 1.5 MB in
// all, kept by the browser after that). Follows the same rules as the music:
// starts on a tap, pauses while the app is hidden, and obeys the volume and
// mute in the music panel.

import { onUserGesture, wakeContext } from './audioUnlock';
import { canoes } from './canoes';
import { FIRE, underfoot } from './gardenLayout';
import { hitSound, type HitKind } from './games/yardSound';
import { clamp, isOutside, seededRandom } from './lobbyMath';
import { inCanoe, inForest, walkDistance } from './forestPath';
import { FALLS, UNDERPASSES, RIVER_LINE, shore } from './forestLayout';

export interface Place { level: number; cutoff: number }
const ease = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How the club's music sounds from where you stand: full inside, softer and rounder the farther out you go, gone a few steps down the boardwalk. */
export function musicOutside(x: number, z: number): Place {
  if (!isOutside(x)) return { level: 1, cutoff: 20000 };
  // distance from the speakers either side of the door
  const d = Math.hypot(x - 12, Math.max(0, Math.abs(z) - 1.4));
  const lost = inForest(x, z) ? 1 - ease(12, 24, z) : 1;
  // never silent on the terrace: far across it, it is still there, like music from down the street
  return { level: (0.2 + 0.48 * Math.exp(-d / 8.5)) * lost, cutoff: clamp(9000 * Math.exp(-d / 8), 1500, 9000) };
}

const CAVE = RIVER_LINE.slice(UNDERPASSES[1].from, UNDERPASSES[1].to + 1);
const DOOR = CAVE[CAVE.length - 1];

/**
 * How loud the falling water is. Only people out on the river hear it, only
 * close to a fall, and it is gone again once they have passed.
 */
export function fallsAt(x: number, z: number, riding: boolean): number {
  if (!riding) return 0;
  let near = 0;
  for (const f of FALLS) near = Math.max(near, (0.7 + 0.3 * Math.min(1, f.w / 5)) * (1 - ease(4, 17, Math.hypot(f.x - x, f.z - z))));
  // the two falls at the way out of the cave
  return Math.max(near, 0.75 * (1 - ease(1.5, 11, Math.hypot(DOOR.x - x, DOOR.z - z))));
}

/**
 * Which ear a sound at (sx, sz) is nearer, from -1 (left) to 1 (right), for someone at
 * (x, z) looking along (lookX, lookZ). Right beside you it is all around, not in one ear.
 */
export function earFor(x: number, z: number, lookX: number, lookZ: number, sx: number, sz: number): number {
  const dx = sx - x; const dz = sz - z; const d = Math.hypot(dx, dz); const l = Math.hypot(lookX, lookZ);
  if (d < 1e-3 || l < 1e-3) return 0;
  return clamp((dz * lookX - dx * lookZ) / (d * l), -1, 1) * 0.72 * ease(0.4, 3.5, d);
}

/** The fall you hear most from here. */
function nearestFall(x: number, z: number): { x: number; z: number } {
  let best: { x: number; z: number } = DOOR; let d = Math.hypot(DOOR.x - x, DOOR.z - z);
  for (const f of FALLS) { const q = Math.hypot(f.x - x, f.z - z); if (q < d) { d = q; best = f; } }
  return best;
}

const RATE = 22050;
type Bed = 'forest' | 'stream' | 'falls' | 'fire';
/** Each recording repeats from a quarter second in, for this many seconds. */
const BEDS: Record<Bed, number> = { forest: 26, stream: 14, falls: 13, fire: 18 };
/**
 * The forest was recorded among insects that never stop, all of them above
 * this pitch. They are taken out, and the air, the leaves and the frogs stay.
 */
const HUSH = 2900;
/** One cricket's chirp, lifted out of the hum round it (Hz, and how narrowly). */
const CHIRP = { at: 3650, narrow: 7 };
/** A cricket is heard here and there, never all the time: how long the quiet lasts (seconds), and how long it sings. */
export const bugs = (roll: number, first = false) => ({ wait: first ? 12 + roll * 18 : 45 + roll * 60, sings: 2.2 + roll * 1.6 });
/** Loudness of each at its fullest. */
const MIX: Record<Bed, number> = { forest: 0.7, stream: 0.42, falls: 0.6, fire: 0.9 };

/** Short sounds, side by side in one file: where each starts and how long it lasts (seconds). */
const SHOTS = {
  owl: [[0.12, 4.9], [5.14, 6.1]],
  frog: [[11.36, 2.275], [13.755, 2.075], [15.95, 2.025], [18.095, 1.725]],
  call: [[19.94, 6.105], [26.165, 7.187], [33.472, 4.88]],
  knock: [[38.472, 2.898], [41.49, 3.019]],
  drip: [[44.629, 1.9], [46.649, 1.9], [48.669, 1.9], [50.689, 1.9], [52.709, 1.9]],
  wood: [[54.729, 0.08], [54.929, 0.073], [55.122, 0.082], [55.324, 0.089], [55.533, 0.085]],
  stone: [[55.738, 0.122], [55.98, 0.124], [56.223, 0.129], [56.472, 0.127], [56.719, 0.13]],
  grass: [[56.97, 0.113], [57.203, 0.153], [57.476, 0.154], [57.75, 0.093], [57.963, 0.109]],
} satisfies Record<string, ReadonlyArray<readonly [number, number]>>;
type Shot = keyof typeof SHOTS;

/** Fetches and unpacks a recording. Kept at 32 kHz: plenty for the outdoors, and a third less memory on a phone. */
async function record(ctx: AudioContext, name: string): Promise<AudioBuffer> {
  const res = await fetch(`/lobby/sounds/${name}.mp3`);
  if (!res.ok) throw new Error(name);
  const data = await res.arrayBuffer();
  let by: BaseAudioContext = ctx;
  try { by = new OfflineAudioContext(1, 1, 32000); } catch { /* this browser only does its own rate */ }
  return by.decodeAudioData(data);
}

interface Playing { gain: GainNode; at: number; pan: StereoPannerNode | null; ear: number }
interface Night { kind: Shot; volume: number; tone: number; wait: [number, number] }

/** What might be heard next from here, and how long the quiet after it lasts. */
export function nextVoice(where: 'terrace' | 'forest' | 'water' | 'cave', roll: number): Night {
  if (where === 'cave') return { kind: 'drip', volume: 0.22, tone: 7000, wait: [0.8, 2.6] };
  if (where === 'terrace') return { kind: 'owl', volume: 0.10, tone: 1800, wait: [26, 55] };
  const long: [number, number] = [6, 15];
  if (where === 'water' && roll < 0.42) return { kind: 'frog', volume: 0.09, tone: 3600, wait: long };
  if (roll < 0.58) return { kind: 'call', volume: 0.13, tone: 2600, wait: [9, 18] };
  if (roll < 0.78) return { kind: 'owl', volume: 0.12, tone: 2400, wait: long };
  if (roll < 0.90) return { kind: 'knock', volume: 0.08, tone: 2200, wait: long };
  return { kind: 'frog', volume: 0.06, tone: 2400, wait: long };
}

export class GardenSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private shots: AudioBuffer | null = null;
  private readonly asked = new Set<string>();
  private readonly beds = new Map<Bed, Playing>();
  private readonly stopListening: () => void;
  private readonly rand = seededRandom(Math.floor((typeof performance === 'undefined' ? 0 : performance.now()) * 7) + 11);
  private walked = 0;
  private last: { x: number; z: number } | null = null;
  private count = 0;
  private next = 9;
  private insideFor = 0;
  private loud = 0;
  private sent = -1;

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
    // several sounds at once can never pile up into something harsh
    const ceiling = ctx.createDynamicsCompressor();
    ceiling.threshold.value = -14; ceiling.knee.value = 12; ceiling.ratio.value = 4; ceiling.attack.value = 0.006; ceiling.release.value = 0.25;
    this.out.connect(ceiling);
    ceiling.connect(ctx.destination);
  }

  /** Fetches something once. A failure just means that sound stays quiet for now. */
  private want(name: string, then: (b: AudioBuffer) => void) {
    const { ctx } = this;
    if (!ctx || this.asked.has(name)) return;
    this.asked.add(name);
    record(ctx, name).then((b) => { if (this.ctx === ctx) then(b); })
      // no signal just now: ask again in a while
      .catch(() => { window.setTimeout(() => this.asked.delete(name), 15000); });
  }

  /** Sets how loud a recording that plays all the time should be, starting it the first time it is needed. */
  private bed(name: Bed, level: number, glide: number, ear = 0) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const p = this.beds.get(name);
    if (!p) {
      if (level <= 0.001) return;
      this.want(name, (b) => {
        const src = ctx.createBufferSource();
        src.buffer = b;
        src.loop = true;
        src.loopStart = 0.25;
        src.loopEnd = Math.min(b.duration, 0.25 + BEDS[name]);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        if (name === 'forest') {
          let from: AudioNode = src;
          for (const q of [0.51, 0.6, 0.9, 2.56]) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = HUSH; f.Q.value = 20 * Math.log10(q); from.connect(f); from = f; }
          from.connect(gain);
        } else src.connect(gain);
        const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        if (pan) { gain.connect(pan); pan.connect(out); } else gain.connect(out);
        src.start(0, 0.25 + this.rand() * BEDS[name] * 0.9);
        this.beds.set(name, { gain, at: -1, pan, ear: 0 });
      });
      return;
    }
    const v = level * MIX[name];
    if (p.pan && v > 0.002 && Math.abs(ear - p.ear) > 0.02) { p.ear = ear; p.pan.pan.setTargetAtTime(ear, ctx.currentTime, 0.12); }
    if (Math.abs(v - p.at) < 0.002 && (v > 0 || p.at === 0)) return;
    p.at = v;
    p.gain.gain.setTargetAtTime(v, ctx.currentTime, glide);
  }

  /** Call often: where you are, how loud sound should be (0 to 1), and which way you look. */
  update(x: number, z: number, volume: number, dt: number, lookX = 0, lookZ = -1) {
    const ctx = this.ctx;
    const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.last = { x, z };
    this.facing = [lookX, lookZ];
    if (!ctx || !this.out) return;
    const outside = isOutside(x);
    this.insideFor = outside || x > 10 ? 0 : this.insideFor + dt;
    // a few seconds back inside: let the sound engine rest
    if (this.insideFor > 4) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); return; }
    // (after a phone call an iPhone says "interrupted", not "suspended")
    if (ctx.state !== 'running' && ctx.state !== 'closed' && document.visibilityState !== 'hidden') void ctx.resume().catch(() => {});
    if (x > 10) this.want('shots', (b) => { this.shots = b; });
    // the night comes in at the doorway and is all around you a few steps out
    this.loud = volume * clamp((x - 10.6) / 4.5, 0, 1);
    if (Math.abs(this.loud - this.sent) > 0.002) { this.sent = this.loud; this.out.gain.setTargetAtTime(this.loud, ctx.currentTime, 0.25); }

    const beyond = outside && inForest(x, z);
    const afloat = beyond && inCanoe(x, z);
    const s = beyond ? (afloat ? 99 : walkDistance(x, z).s) : 0;
    const deep = beyond ? ease(1, 24, s) : 0;
    const riding = afloat && !!canoes.mine;
    const falls = fallsAt(x, z, riding);
    const cave = afloat && CAVE.some((p) => Math.hypot(p.x - x, p.z - z) < 4);
    this.bed('forest', deep * (cave ? 0.18 : 1 - 0.5 * falls), 0.9);
    this.bed('fire', outside && !beyond ? Math.exp(-Math.hypot(x - FIRE.x, z - FIRE.z) / 2.6) : 0, 0.3, earFor(x, z, lookX, lookZ, FIRE.x, FIRE.z));
    // water is heard only from a canoe: a quiet lapping, and the falls as they pass
    this.bed('stream', riding ? 0.55 : afloat ? 0.3 : 0, 1);
    const fall = falls > 0 ? nearestFall(x, z) : FALLS[0];
    this.bed('falls', falls, 0.7, earFor(x, z, lookX, lookZ, fall.x, fall.z));

    if (outside && !cave && !riding) this.bugsIn -= dt;
    if (this.bugsIn <= 0) {
      const b = bugs(this.rand());
      this.bugsIn = b.wait;
      this.cricket(b.sings, beyond ? 0.16 : 0.2);
    }
    this.next -= dt;
    if (this.next <= 0 && this.shots) {
      const where = cave ? 'cave' : afloat || (deep > 0.9 && shore(x, z) < 3) ? 'water' : deep > 0.4 ? 'forest' : 'terrace';
      const v = nextVoice(where, this.rand());
      this.next = v.wait[0] + this.rand() * (v.wait[1] - v.wait[0]);
      this.play(v.kind, v.volume * (0.65 + 0.35 * this.rand()), v.tone * (0.8 + 0.4 * this.rand()), this.rand() * 1.7 - 0.85);
    }

    // jumps (sitting down, arriving) are not steps, and neither is a canoe ride
    if (!outside || moved > 1.2 || inCanoe(x, z)) { this.walked = 0; return; }
    this.walked += moved;
    const speed = dt > 0 ? moved / dt : 0;
    const stride = speed > 2.6 ? 1.15 : 0.74;
    if (this.walked > stride) {
      this.walked = 0;
      const on = underfoot(x, z);
      this.play(on, (speed > 2.6 ? 0.30 : 0.19) * (on === 'grass' ? 0.6 : on === 'wood' ? 0.8 : 0.6), on === 'wood' ? 2600 : 4200, this.count % 2 ? 0.08 : -0.08);
    }
  }

  /** One short sound, a little different every time. */
  private play(kind: Shot, volume: number, tone: number, side: number) {
    const { ctx, out, shots } = this;
    if (!ctx || !out || !shots) return;
    const list = SHOTS[kind];
    const [at, long] = list[(this.count++ * 3 + Math.floor(this.rand() * 2)) % list.length];
    const src = ctx.createBufferSource();
    src.buffer = shots;
    const step = kind === 'wood' || kind === 'stone' || kind === 'grass';
    src.playbackRate.value = 0.92 + this.rand() * 0.16;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = tone;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(soft);
    soft.connect(g);
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      g.connect(pan);
      pan.connect(out);
    } else g.connect(out);
    src.start(0, Math.max(0, at - (step ? 0 : 0.03)), long + 0.05);
  }

  private bugsIn = bugs(0.5, true).wait;
  private crickets: AudioBuffer | null = null;
  /** One cricket, a few chirps from somewhere in the dark, and then quiet again. */
  private cricket(long: number, volume: number) {
    const { ctx, out, crickets } = this;
    if (!ctx || !out) return;
    if (!crickets) { this.want('night', (b) => { this.crickets = b; }); this.bugsIn = Math.min(this.bugsIn, 6); return; }
    const src = ctx.createBufferSource();
    src.buffer = crickets;
    let from: AudioNode = src;
    for (let i = 0; i < 2; i++) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = CHIRP.at; f.Q.value = CHIRP.narrow; from.connect(f); from = f; }
    const g = ctx.createGain();
    const t = ctx.currentTime;
    const v = volume * (0.6 + 0.4 * this.rand());
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.35);
    g.gain.setValueAtTime(v, t + long - 0.7);
    g.gain.linearRampToValueAtTime(0, t + long);
    from.connect(g);
    if (typeof ctx.createStereoPanner === 'function') { const p = ctx.createStereoPanner(); p.pan.value = this.rand() * 1.6 - 0.8; g.connect(p); p.connect(out); } else g.connect(out);
    src.start(0, this.rand() * Math.max(0, crickets.duration - long - 0.2), long);
  }

  private readonly hits = new Map<string, AudioBuffer>();
  /** A ball on a rim, a bag on a board, iron on iron: heard from (x, z). */
  hit(kind: HitKind, v: number, x: number, z: number) {
    const { ctx, out } = this;
    if (!ctx || !out || v < 0.01) return;
    const n = Math.floor(this.rand() * 3);
    const key = `${kind}${n}`;
    let b = this.hits.get(key);
    if (!b) {
      const data = hitSound(kind, ctx.sampleRate, n);
      b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.copyToChannel(data, 0);
      this.hits.set(key, b);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = 0.96 + this.rand() * 0.08;
    // softer knocks are duller as well as quieter
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1400 + 14000 * Math.min(1, v * 1.4);
    const g = ctx.createGain();
    g.gain.value = Math.min(1, v) * 1.15;
    src.connect(soft); soft.connect(g);
    if (typeof ctx.createStereoPanner === 'function' && this.last) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = earFor(this.last.x, this.last.z, this.facing[0], this.facing[1], x, z) * 0.6;
      g.connect(pan); pan.connect(out);
    } else g.connect(out);
    src.start();
  }
  private facing: [number, number] = [0, -1];

  /** The gentle giant, answering from far off as it goes by under the canoe. */
  giant() {
    this.play('call', 0.30, 2200, -0.35);
    window.setTimeout(() => this.play('call', 0.20, 1500, 0.45), 8200);
    this.next = Math.max(this.next, 16);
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
