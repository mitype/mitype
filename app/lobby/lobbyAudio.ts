// Background music for the lobby.
//
// Plays the house playlist through the Web Audio API: an <audio> element feeds
// a gain node (volume and mute, which also works on iPhones, where the audio
// element's own volume is fixed) and an analyser, so the screen, the DJ's
// equaliser and the stage lights can move with the actual music.
//
// Browsers only allow sound after the person taps or presses a key, so the
// player starts on the first interaction when music is switched on.
//
// After that it looks after itself. Phones stop, stall or silence web audio
// when you use another app, take a call, or turn a microphone on, and do not
// always say so. Once a second (tend) the player checks that sound is really
// coming out, and if not it goes from the gentlest fix to a whole new set of
// audio parts, which is what closing and reopening the app used to do.

import { HOUSE_TRACKS, shuffledOrder, type Track } from '../lib/musicLibrary';
import { setAudioSession, wakeContext } from './audioUnlock';

export interface MusicPrefs { on: boolean; volume: number; muted: boolean }

const PREFS_KEY = 'mitype-lobby-music';
export const DEFAULT_PREFS: MusicPrefs = { on: true, volume: 0.35, muted: false };

export function readMusicPrefs(): MusicPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<MusicPrefs>;
    return {
      on: typeof p.on === 'boolean' ? p.on : DEFAULT_PREFS.on,
      volume: typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : DEFAULT_PREFS.volume,
      muted: typeof p.muted === 'boolean' ? p.muted : DEFAULT_PREFS.muted,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveMusicPrefs(p: MusicPrefs) {
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
/**
 * How loud the music is from a place. Outside, a low volume setting takes less
 * away from it, so at any setting it stays in step with the night sounds
 * round you and can still be made out right across the terrace.
 */
export function outdoorGain(volume: number, muted: boolean, level: number): number {
  if (muted) return 0;
  if (level >= 1) return volume * volume;
  return level * Math.min(Math.pow(volume, 2 - 0.8 * (1 - level)), (volume * volume * (0.55 + 0.4 * level)) / Math.max(level, 1e-6));
}

/** One set of audio parts: the element that plays a song and everything it runs through. */
interface Deck {
  audio: HTMLAudioElement;
  /** Null in a browser without Web Audio: just the plain element. */
  ctx: AudioContext | null;
  gain: GainNode | null;
  analyser: AnalyserNode | null;
  tone: BiquadFilterNode | null;
  bins: Uint8Array<ArrayBuffer>;
  wave: Uint8Array<ArrayBuffer>;
}

/** What tend() saw last time, to tell whether things are moving. */
interface Look { at: number; song: number; clock: number; moved: number; heard: number }

/** How often the player checks on itself (ms). */
export const TEND_MS = 1000;
/** A song that plays but gives no sound at all for this long is not really playing (ms). */
const SILENT_MS = 4000;
/** A song that does not move for this long is stuck, even on a slow connection (ms). */
const STUCK_MS = 9000;
/** How quiet the music goes while your mic is on. The phone already takes most of it out of your voice. */
const DUCK = 0.6;

/** iPhones and iPads (which say they are Macs). */
function appleTouch(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export class LobbyMusic {
  private deck: Deck | null = null;
  /** A new deck getting ready to take over from this one. */
  private coming: { deck: Deck; until: number } | null = null;
  /** How it sounds from where you are (outside it is softer and rounder). */
  private place = { level: 1, cutoff: 20000 };
  private readonly order: number[];
  private index = 0;
  private prefs: MusicPrefs;
  private level = 0;
  private average = 0;
  private kick = 0;
  private beat = 0;
  private beatAt = 0;
  private ducked = false;
  /** The person has tapped, so there should be music from now on. */
  private begun = false;
  private hidden = false;
  /** Tracks that failed to load in a row. */
  private failures = 0;
  /** When to try loading again after a failure (0: nothing failed). */
  private retryAt = 0;
  /** True while the mic is on: the iPhone audio session must allow recording. */
  private recording = false;
  /** Checks in a row that found no music. */
  private strikes = 0;
  /** Take new audio parts at the next tap: this phone may have gone quiet without saying so. */
  private stale = false;
  private look: Look | null = null;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly later = new Set<ReturnType<typeof setTimeout>>();
  onTrack: ((track: Track) => void) | null = null;

  constructor(prefs: MusicPrefs) {
    this.prefs = prefs;
    this.order = shuffledOrder(HOUSE_TRACKS.length);
    this.timer = setInterval(() => this.tend(), TEND_MS);
  }

  get track(): Track {
    return HOUSE_TRACKS[this.order[this.index]];
  }

  get playing(): boolean {
    return !!this.deck && !this.deck.audio.paused;
  }

  /** Should there be music right now? */
  private get wanted(): boolean {
    return this.begun && this.prefs.on && !this.hidden;
  }

  /** Puts a set of audio parts together. The AudioContext wakes inside a tap. */
  private build(): Deck {
    const audio = new Audio();
    audio.preload = 'none';
    audio.crossOrigin = 'anonymous';
    audio.setAttribute('playsinline', '');
    const ctx = wakeContext(null);
    const d: Deck = { audio, ctx, gain: null, analyser: null, tone: null, bins: new Uint8Array(128), wave: new Uint8Array(256) };
    audio.addEventListener('ended', () => { if (this.deck === d) { this.failures = 0; this.next(); } });
    audio.addEventListener('playing', () => { if (this.deck === d) { this.failures = 0; this.retryAt = 0; this.onTrack?.(this.track); } });
    audio.addEventListener('error', () => {
      if (this.deck !== d || !audio.getAttribute('src')) return;
      // no signal, or a bad file: wait a little longer each time, and never give up
      this.failures++;
      this.retryAt = Date.now() + Math.min(15000, 700 * 2 ** this.failures);
    });
    // stopped by something other than us (a call, another app, the mic): look into it right away
    audio.addEventListener('pause', () => { if (this.deck === d && this.wanted && !audio.ended) this.soon(300); });
    if (ctx) {
      ctx.addEventListener?.('statechange', () => { if (this.deck === d && this.wanted && ctx.state !== 'running') this.soon(300); });
      const source = ctx.createMediaElementSource(audio);
      d.gain = ctx.createGain();
      d.gain.gain.value = 0;
      d.analyser = ctx.createAnalyser();
      d.analyser.fftSize = 256;
      d.analyser.smoothingTimeConstant = 0.6;
      d.tone = ctx.createBiquadFilter();
      d.tone.type = 'lowpass';
      d.tone.Q.value = 0.4;
      d.tone.frequency.value = this.place.cutoff;
      source.connect(d.analyser);
      d.analyser.connect(d.tone);
      d.tone.connect(d.gain);
      d.gain.connect(ctx.destination);
    }
    return d;
  }

  private retire(d: Deck) {
    d.audio.pause();
    d.audio.removeAttribute('src');
    d.audio.load();
    void d.ctx?.close().catch(() => {});
  }

  /** Wakes a deck and plays it. Safe to call as often as you like. */
  private run(d: Deck) {
    wakeContext(d.ctx);
    if (d.audio.paused) void d.audio.play().catch(() => { /* not allowed yet: the next tap or check tries again */ });
  }

  /**
   * Call from a tap or key press: sets up the audio and starts playing.
   * Everything that needs the gesture happens right away, before any wait,
   * because phones only allow sound to start inside the gesture itself.
   */
  start() {
    if (!this.prefs.on) return;
    this.begun = true;
    // a tap means the app is in front, whatever the phone last told us
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') this.hidden = false;
    if (this.hidden) return;
    if (!this.recording) setAudioSession('playback');
    if (!this.deck) {
      this.deck = this.build();
      this.look = null;
      this.load();
      this.applyVolume(0.25);
    }
    // the last song would not load: a tap is a good moment to ask again
    if (this.retryAt) this.load();
    this.run(this.deck);
    if (this.coming) this.run(this.coming.deck);
    else if (this.stale && (navigator.userActivation?.isActive ?? true)) this.renew();
  }

  pause() {
    this.deck?.audio.pause();
    this.drop();
  }

  next() {
    this.index = (this.index + 1) % this.order.length;
    this.drop();
    if (!this.deck) { if (this.prefs.on) this.start(); return; }
    this.load();
    if (this.wanted) this.run(this.deck);
  }

  /**
   * A fresh set of audio parts, at the same spot in the same song. The old
   * one plays on until the new one is really going, so nobody hears a gap.
   */
  private renew() {
    if (this.coming || !this.deck) return;
    const from = this.deck.audio.currentTime;
    let deck: Deck;
    try { deck = this.build(); } catch { return; }
    const { audio } = deck;
    this.coming = { deck, until: Date.now() + 8000 };
    audio.addEventListener('loadedmetadata', () => { if (from > 1 && from < audio.duration - 2) audio.currentTime = from; }, { once: true });
    audio.addEventListener('playing', () => this.takeOver());
    deck.ctx?.addEventListener?.('statechange', () => this.takeOver());
    audio.src = this.track.src;
    this.run(deck);
  }

  private takeOver() {
    const { coming, deck: old } = this;
    if (!coming || coming.deck.audio.paused || coming.deck.audio.readyState < 3 || (coming.deck.ctx && coming.deck.ctx.state !== 'running')) return;
    this.coming = null;
    this.deck = coming.deck;
    this.stale = false;
    this.strikes = 0;
    this.look = null;
    this.failures = 0;
    this.retryAt = 0;
    if (old) {
      if (old.gain && old.ctx) old.gain.gain.setTargetAtTime(0, old.ctx.currentTime, 0.12);
      this.after(700, () => this.retire(old));
    }
    this.applyVolume(0.25);
    this.onTrack?.(this.track);
  }

  /** Lets go of a deck that was getting ready. */
  private drop() {
    if (!this.coming) return;
    const { deck } = this.coming;
    this.coming = null;
    this.retire(deck);
  }

  private after(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.later.delete(t); fn(); }, ms);
    this.later.add(t);
  }

  private soon(ms: number) {
    this.after(ms, () => this.tend());
  }

  /** What is wrong with the music, if anything. */
  private trouble(d: Deck, now: number): 'none' | 'wait' | 'stopped' | 'dead' {
    const song = d.audio.currentTime;
    const clock = d.ctx?.currentTime ?? 0;
    const l = this.look ?? { at: now, song, clock, moved: now, heard: now };
    if (Math.abs(song - l.song) > 0.05) l.moved = now;
    if (d.analyser) {
      d.analyser.getByteTimeDomainData(d.wave);
      if (d.wave.some((v) => v !== 128)) l.heard = now;
      // songs begin and end softly
      if (song < 3 || song > d.audio.duration - 5) l.heard = now;
    } else l.heard = now;
    // the engine says it is running, but its clock stands still
    const frozen = !!d.ctx && now - l.at > 400 && clock === l.clock;
    this.look = { ...l, at: now, song, clock };
    if (d.audio.paused || (d.ctx && d.ctx.state !== 'running')) return 'stopped';
    if (now - l.moved > STUCK_MS || (now - l.heard > SILENT_MS && now - l.moved < 1500) || (frozen && now - l.moved > 1500)) return 'dead';
    return now - l.moved > 1500 ? 'wait' : 'none';
  }

  /** Makes sure there is music whenever there should be. Runs once a second and after anything that could stop it. */
  tend(now = Date.now()) {
    if (!this.wanted || !this.deck) { this.look = null; return; }
    if (this.coming) {
      this.takeOver();
      if (this.coming && now > this.coming.until) { this.drop(); this.stale = true; }
    }
    const d = this.deck;
    if (this.retryAt) {
      if (now < this.retryAt) return;
      this.retryAt = 0;
      // the same song once more, then on to another
      if (this.failures > 1) this.next(); else { this.load(); this.run(d); }
      return;
    }
    const state = this.trouble(d, now);
    if (state === 'none') { this.strikes = 0; return; }
    if (state === 'wait') return;
    this.strikes++;
    if (state === 'stopped') this.run(d);
    // told to play and still nothing: stop the engine and start it again
    if (d.ctx && this.strikes % 6 === 3) { const { ctx } = d; void ctx.suspend().then(() => ctx.resume()).catch(() => {}); }
    // still nothing: new parts, now if the phone lets us, or else at the next tap
    if (state === 'dead' || this.strikes >= 5) {
      this.stale = true;
      if (this.strikes % 5 === 0 || state === 'dead') this.renew();
    }
  }

  /** Quieter while your mic is on, so the music is not sent along with your voice. */
  setMic(state: 'off' | 'starting' | 'on') {
    const recording = state !== 'off';
    if (this.recording === recording && this.ducked === (state === 'on')) return;
    this.recording = recording;
    this.ducked = state === 'on';
    this.applyVolume(0.2);
    if (state === 'starting') return;
    // a mic going on or off changes how an iPhone plays everything else
    this.look = null;
    if (this.deck && appleTouch()) this.stale = true;
    this.soon(400);
  }

  /** Where the listener is: 1 and 20000 inside the club, less of both out on the terrace. */
  setPlace(level: number, cutoff: number) {
    if (Math.abs(level - this.place.level) < 0.005 && Math.abs(cutoff - this.place.cutoff) < 40 && (level > 0) === (this.place.level > 0)) return;
    this.place = { level, cutoff };
    const d = this.deck;
    if (d?.tone && d.ctx) d.tone.frequency.setTargetAtTime(cutoff, d.ctx.currentTime, 0.15);
    this.applyVolume();
  }

  /** How loud other sounds should be to sit with the music (0 when muted, less while your mic is on). */
  get loudness(): number {
    return this.prefs.muted ? 0 : Math.sqrt(this.prefs.volume) * (this.ducked ? DUCK : 1);
  }

  /** Pauses while the app is hidden (another app or tab, or the phone locked), and picks up after. */
  setHidden(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.look = null;
    this.strikes = 0;
    const d = this.deck;
    if (!d) return;
    if (hidden) {
      this.drop();
      d.audio.pause();
      if (d.gain && d.ctx) { d.gain.gain.cancelScheduledValues(d.ctx.currentTime); d.gain.gain.value = 0; }
      // left running, an iPhone may cut its sound and still call it running
      void d.ctx?.suspend().catch(() => {});
      return;
    }
    if (appleTouch()) this.stale = true;
    this.retryAt = 0;
    if (!this.wanted) return;
    if (!this.recording) setAudioSession('playback');
    this.run(d);
    this.applyVolume(0.5);
    // phones can take a moment to hand the speaker back
    this.soon(350);
  }

  setPrefs(p: MusicPrefs) {
    const wasOn = this.prefs.on;
    this.prefs = p;
    this.applyVolume();
    if (!p.on) this.pause();
    else if (!wasOn) this.start();
  }

  /**
   * How hard the music is hitting right now, 0 to 1, with a jump on each kick
   * drum. Read once a frame by the room.
   */
  pulse(): number {
    const d = this.deck;
    if (!d?.analyser || d.audio.paused) return -1;
    // the room, the stage and the terrace all ask: listen once a frame, so a kick fades at the same pace whoever asks
    const now = performance.now();
    const since = now - this.beatAt;
    if (since < 5) return this.beat;
    this.beatAt = now;
    const steps = Math.min(6, since / 16.7);
    d.analyser.getByteFrequencyData(d.bins);
    // Bass: the lowest few bins (roughly 40 to 200 Hz).
    let sum = 0;
    for (let i = 1; i < 6; i++) sum += d.bins[i];
    const bass = sum / (5 * 255);
    this.average += (bass - this.average) * (1 - Math.pow(0.95, steps));
    // A kick is bass clearly above its recent average.
    if (bass > this.average * 1.18 && bass > 0.35) this.kick = 1;
    this.kick *= Math.pow(0.88, steps);
    this.level += (bass - this.level) * (1 - Math.pow(0.7, steps));
    this.beat = Math.min(1, Math.max(this.kick, this.level * 0.6));
    return this.beat;
  }

  /**
   * Loudness in `count` bands, 0 to 1, for the DJ's equaliser. The meter tells
   * the truth: once music has been asked for it rests whenever none is playing.
   */
  bands(out: Float32Array): boolean {
    const d = this.deck;
    if (!d?.analyser || d.audio.paused || d.audio.readyState < 3 || d.ctx?.state !== 'running') {
      if (!this.begun || !this.prefs.on) return false;
      out.fill(0);
      return true;
    }
    d.analyser.getByteFrequencyData(d.bins);
    const usable = Math.floor(d.bins.length * 0.7);
    for (let i = 0; i < out.length; i++) {
      // Spread bands on a rising curve so the bass does not take every bar.
      const from = Math.floor(Math.pow(i / out.length, 1.6) * usable);
      const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / out.length, 1.6) * usable));
      let peak = 0;
      for (let b = from; b < to; b++) peak = Math.max(peak, d.bins[b]);
      out[i] = peak / 255;
    }
    return true;
  }

  dispose() {
    clearInterval(this.timer);
    for (const t of this.later) clearTimeout(t);
    this.later.clear();
    this.begun = false;
    this.drop();
    if (this.deck) this.retire(this.deck);
    this.deck = null;
  }

  private load() {
    const d = this.deck;
    if (!d) return;
    this.look = null;
    this.retryAt = 0;
    d.audio.src = this.track.src;
    d.audio.load();
  }

  private applyVolume(glide = 0.05) {
    const d = this.deck;
    if (d?.gain && d.ctx) {
      const duck = this.ducked ? DUCK : 1;
      d.gain.gain.setTargetAtTime(outdoorGain(this.prefs.volume, this.prefs.muted, this.place.level) * duck, d.ctx.currentTime, glide);
    }
  }
}

/**
 * The player the 3D room listens to. Set by the music controls while the
 * lobby is open; read every frame by the screen, the equaliser and the lights.
 */
export const music: { player: LobbyMusic | null } = { player: null };
