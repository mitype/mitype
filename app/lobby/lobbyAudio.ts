// Background music for the lobby.
//
// Plays the house playlist through the Web Audio API: an <audio> element feeds
// a gain node (volume and mute, which also works on iPhones, where the audio
// element's own volume is fixed) and an analyser, so the screen, the DJ's
// equaliser and the stage lights can move with the actual music.
//
// Browsers only allow sound after the person taps or presses a key, so the
// player starts on the first interaction when music is switched on.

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

export class LobbyMusic {
  private readonly audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private tone: BiquadFilterNode | null = null;
  /** How it sounds from where you are (outside it is softer and rounder). */
  private place = { level: 1, cutoff: 20000 };
  private bins: Uint8Array<ArrayBuffer> | null = null;
  private readonly order: number[];
  private index = 0;
  private prefs: MusicPrefs;
  private level = 0;
  private average = 0;
  private kick = 0;
  private beat = 0;
  private beatAt = 0;
  private ducked = false;
  private pausedByHide = false;
  /** Tracks that failed to load in a row (stops skipping forever if none load). */
  private failures = 0;
  /** True while the mic is on: the iPhone audio session must allow recording. */
  private recording = false;
  onTrack: ((track: Track) => void) | null = null;

  constructor(prefs: MusicPrefs) {
    this.prefs = prefs;
    this.order = shuffledOrder(HOUSE_TRACKS.length);
    this.audio = new Audio();
    this.audio.preload = 'none';
    this.audio.crossOrigin = 'anonymous';
    this.audio.setAttribute('playsinline', '');
    this.audio.addEventListener('ended', () => { this.failures = 0; this.next(); });
    this.audio.addEventListener('playing', () => { this.failures = 0; });
    this.audio.addEventListener('error', () => {
      this.failures++;
      if (this.failures < HOUSE_TRACKS.length) this.next();
    });
  }

  get track(): Track {
    return HOUSE_TRACKS[this.order[this.index]];
  }

  get playing(): boolean {
    return !this.audio.paused;
  }

  /**
   * Call from a tap or key press: sets up the audio graph and starts playing.
   * Everything that needs the gesture happens right away, before any wait,
   * because phones only allow sound to start inside the gesture itself.
   */
  start() {
    if (!this.prefs.on) return;
    if (!this.recording) setAudioSession('playback');
    if (!this.ctx) {
      this.ctx = wakeContext(null);
      if (!this.ctx) {
        // No Web Audio: play the plain audio element (no equaliser).
        if (!this.audio.src) this.load();
        this.audio.play().then(() => this.onTrack?.(this.track)).catch(() => {});
        return;
      }
      const source = this.ctx.createMediaElementSource(this.audio);
      this.gain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.6;
      this.bins = new Uint8Array(this.analyser.frequencyBinCount);
      source.connect(this.analyser);
      this.tone = this.ctx.createBiquadFilter();
      this.tone.type = 'lowpass';
      this.tone.Q.value = 0.4;
      this.tone.frequency.value = this.place.cutoff;
      this.analyser.connect(this.tone);
      this.tone.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.applyVolume();
    }
    wakeContext(this.ctx);
    if (!this.audio.src) this.load();
    if (!this.audio.paused) return;
    this.audio.play().then(() => this.onTrack?.(this.track)).catch(() => {
      // Not allowed yet (no tap); the next tap tries again.
    });
  }

  pause() {
    this.audio.pause();
  }

  next() {
    this.index = (this.index + 1) % this.order.length;
    this.load();
    if (this.prefs.on) this.start();
  }

  /** Quieter while your mic is on, so the music is not sent along with your voice. */
  setDuck(on: boolean) {
    this.ducked = on;
    this.recording = on;
    this.applyVolume();
  }

  /** Where the listener is: 1 and 20000 inside the club, less of both out on the terrace. */
  setPlace(level: number, cutoff: number) {
    if (Math.abs(level - this.place.level) < 0.005 && Math.abs(cutoff - this.place.cutoff) < 40) return;
    this.place = { level, cutoff };
    if (this.tone && this.ctx) this.tone.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.15);
    this.applyVolume();
  }

  /** How loud other sounds should be to sit with the music (0 when muted, less while your mic is on). */
  get loudness(): number {
    return this.prefs.muted ? 0 : Math.sqrt(this.prefs.volume) * (this.ducked ? 0.35 : 1);
  }

  /** Pauses while the app is hidden (another tab, or the phone locked), and picks up after. */
  setHidden(hidden: boolean) {
    if (hidden) {
      if (!this.audio.paused) { this.pausedByHide = true; this.audio.pause(); }
    } else if (this.pausedByHide) {
      this.pausedByHide = false;
      if (this.prefs.on) this.start();
    }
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
    if (!this.analyser || !this.bins || this.audio.paused) return -1;
    // the room, the stage and the terrace all ask: listen once a frame, so a kick fades at the same pace whoever asks
    const now = performance.now();
    const since = now - this.beatAt;
    if (since < 5) return this.beat;
    this.beatAt = now;
    const steps = Math.min(6, since / 16.7);
    this.analyser.getByteFrequencyData(this.bins);
    // Bass: the lowest few bins (roughly 40 to 200 Hz).
    let sum = 0;
    for (let i = 1; i < 6; i++) sum += this.bins[i];
    const bass = sum / (5 * 255);
    this.average += (bass - this.average) * (1 - Math.pow(0.95, steps));
    // A kick is bass clearly above its recent average.
    if (bass > this.average * 1.18 && bass > 0.35) this.kick = 1;
    this.kick *= Math.pow(0.88, steps);
    this.level += (bass - this.level) * (1 - Math.pow(0.7, steps));
    this.beat = Math.min(1, Math.max(this.kick, this.level * 0.6));
    return this.beat;
  }

  /** Loudness in `count` bands, 0 to 1, for the DJ's equaliser. */
  bands(out: Float32Array): boolean {
    if (!this.analyser || !this.bins || this.audio.paused) return false;
    this.analyser.getByteFrequencyData(this.bins);
    const usable = Math.floor(this.bins.length * 0.7);
    for (let i = 0; i < out.length; i++) {
      // Spread bands on a rising curve so the bass does not take every bar.
      const from = Math.floor(Math.pow(i / out.length, 1.6) * usable);
      const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / out.length, 1.6) * usable));
      let peak = 0;
      for (let b = from; b < to; b++) peak = Math.max(peak, this.bins[b]);
      out[i] = peak / 255;
    }
    return true;
  }

  dispose() {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    void this.ctx?.close();
    this.ctx = null;
  }

  private load() {
    this.audio.src = this.track.src;
    this.audio.load();
  }

  private applyVolume() {
    if (this.gain && this.ctx) {
      const duck = this.ducked ? 0.35 : 1;
      this.gain.gain.setTargetAtTime(outdoorGain(this.prefs.volume, this.prefs.muted, this.place.level) * duck, this.ctx.currentTime, 0.05);
    }
  }
}

/**
 * The player the 3D room listens to. Set by the music controls while the
 * lobby is open; read every frame by the screen, the equaliser and the lights.
 */
export const music: { player: LobbyMusic | null } = { player: null };
