// Live voice in the lobby, at no cost: audio goes straight between members'
// devices (WebRTC peer to peer). The lobby's Realtime channel only carries the
// short setup messages ("signalling"). Each device connects to the nearest
// few people, and voices get louder as you walk up to someone.
//
// Setup follows the standard "perfect negotiation" pattern, and to keep it
// simple only the member with the lower id starts a connection; the other
// answers. Every connection carries one audio track in both directions from
// the start, so turning your mic on or off never needs a new handshake.
//
// The microphone is off until the member turns it on. Members who have
// blocked each other never connect (the channel drops their messages).

import { supabase } from '../lib/supabaseClient';
import { setAudioSession, wakeContext } from './audioUnlock';
import { clamp } from './lobbyMath';

/** Connect to people this close (metres). */
export const VOICE_CONNECT = 12;
/** Hang up once they are this far away (a gap, so walking at the edge does not flap). */
export const VOICE_DROP = 16;
/** Most voice connections at once (each costs upload bandwidth). */
export const VOICE_MAX_PEERS = 8;

/** Free helpers that let devices find each other. A few backups, so one being down does not matter. */
export const FREE_STUN: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }];

/** How long a connection may take before we tell the member it is not getting through. */
export const VOICE_CONNECT_TIMEOUT_MS = 15000;

/** How loud someone sounds at a distance: full within 2 m, fading out by 14 m. */
export function voiceVolume(distance: number): number {
  const t = clamp(1 - (distance - 2) / 12, 0, 1);
  return t * t;
}

interface Peer {
  id: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  audio: HTMLAudioElement;
  stream: MediaStream | null;
  analyser: AnalyserNode | null;
  level: number;
  /** Candidates that arrived before the description they belong to. */
  pending: RTCIceCandidateInit[];
  /** Fires if this connection has not come up in time. */
  timer: number;
  /** Already told the member about this one. */
  warned: boolean;
}

export type MicState = 'off' | 'starting' | 'on' | 'blocked' | 'unsupported';

export class LobbyVoice {
  private readonly peers = new Map<string, Peer>();
  private iceServers: RTCIceServer[] = FREE_STUN;
  private mic: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private readonly muted = new Set<string>();
  /** People my voice is not sent to (they are outside my private booth, or I am outside theirs). */
  private readonly walledOff = new Set<string>();
  /** Quiet mode: every voice muted on this device. */
  private quiet = false;
  private readonly buf = new Uint8Array(256);
  private micLevelValue = 0;
  private closed = false;
  /** Can this browser make voice connections at all (separate from having a mic). */
  private readonly rtcOk = typeof RTCPeerConnection !== 'undefined';
  micState: MicState = 'off';
  onChange: (() => void) | null = null;
  /** Called when a nearby person's voice cannot connect on this network (once per person). */
  private onTrouble: ((id: string) => void) | null = null;
  setTroubleListener(fn: ((id: string) => void) | null) {
    this.onTrouble = fn;
  }
  /** Connections that stalled while my mic was off (told about once the mic goes on). */
  private readonly stalled = new Set<string>();

  /** Who to tell when the mic or the connections change (the on screen controls). */
  setListener(fn: (() => void) | null) {
    this.onChange = fn;
  }

  private readonly me: string;
  private readonly send: (m: Record<string, unknown>) => void;

  constructor(me: string, send: (m: Record<string, unknown>) => void) {
    this.me = me;
    this.send = send;
    if (typeof RTCPeerConnection === 'undefined') this.micState = 'unsupported';
    void this.loadIceServers();
  }

  /** Ask our server for connection helpers (adds a relay when one is set up). */
  private async loadIceServers() {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/lobby/ice', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const json = (await res.json()) as { iceServers?: RTCIceServer[] };
      if (Array.isArray(json.iceServers) && json.iceServers.length) this.iceServers = json.iceServers;
    } catch {
      // Free STUN still works for most people.
    }
  }

  /** Call from a tap or key press: lets voices play (browsers need a gesture first). */
  /**
   * Call on every tap or key press: wakes the audio and starts any voice
   * that the phone has not let play yet. Cheap once everything plays.
   */
  unlock() {
    if (this.closed) return;
    this.unlocked = true;
    this.ctx = wakeContext(this.ctx);
    for (const p of this.peers.values()) {
      if (p.audio.paused && p.audio.srcObject) void p.audio.play().catch(() => {});
      if (p.stream && !p.analyser) this.listenTo(p);
    }
  }

  /** Measures how loud someone is, to light up their name tag while they talk. */
  private listenTo(p: Peer) {
    if (!this.ctx || !p.stream) return;
    try {
      p.analyser = this.ctx.createAnalyser();
      p.analyser.fftSize = 512;
      this.ctx.createMediaStreamSource(p.stream).connect(p.analyser);
    } catch {
      p.analyser = null;
    }
  }

  // --- the microphone ---------------------------------------------------------

  async startMic() {
    if (this.closed || this.micState === 'on' || this.micState === 'starting' || this.micState === 'unsupported') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setMic('unsupported');
      return;
    }
    this.unlock();
    setAudioSession('play-and-record');
    this.setMic('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (this.closed) { stream.getTracks().forEach((t) => t.stop()); return; }
      this.mic = stream;
      const track = stream.getAudioTracks()[0] ?? null;
      for (const p of this.peers.values()) this.attachMic(p, this.walledOff.has(p.id) ? null : track);
      if (this.ctx) {
        if (this.ctx.state === 'suspended') await this.ctx.resume();
        this.micAnalyser = this.ctx.createAnalyser();
        this.micAnalyser.fftSize = 512;
        this.ctx.createMediaStreamSource(stream).connect(this.micAnalyser);
      }
      track?.addEventListener('ended', () => this.stopMic());
      this.setMic('on');
      for (const id of [...this.stalled]) this.noteStalled(id);
    } catch {
      setAudioSession('playback');
      this.setMic('blocked');
    }
  }

  stopMic() {
    const mic = this.mic;
    this.mic = null;
    this.micAnalyser = null;
    for (const p of this.peers.values()) this.attachMic(p, null);
    mic?.getTracks().forEach((t) => t.stop());
    if (mic) setAudioSession('playback');
    if (this.micState === 'on' || this.micState === 'starting') this.setMic('off');
  }

  private setMic(s: MicState) {
    this.micState = s;
    this.onChange?.();
  }

  private attachMic(p: Peer, track: MediaStreamTrack | null) {
    const t = p.pc.getTransceivers().find((x) => x.receiver.track?.kind === 'audio' || x.sender.track?.kind === 'audio') ?? p.pc.getTransceivers()[0];
    if (!t) return;
    void t.sender.replaceTrack(track).catch(() => {});
  }

  /** How loud I am right now (0 to 1), for the mic button. */
  micLevel(): number {
    if (!this.micAnalyser) return 0;
    this.micLevelValue = this.levelOf(this.micAnalyser, this.micLevelValue);
    return this.micLevelValue;
  }

  // --- muting other people ---------------------------------------------------------

  isMuted(id: string): boolean {
    return this.muted.has(id);
  }

  setMuted(id: string, muted: boolean) {
    if (muted) this.muted.add(id); else this.muted.delete(id);
    const p = this.peers.get(id);
    if (p) p.audio.muted = this.silenced(id);
    this.onChange?.();
  }

  isQuiet(): boolean {
    return this.quiet;
  }

  /** Quiet mode: mutes every voice on this device (your own mic keeps working). */
  setQuiet(on: boolean) {
    this.quiet = on;
    for (const [id, p] of this.peers) p.audio.muted = this.silenced(id);
    this.onChange?.();
  }

  private silenced(id: string): boolean {
    return this.quiet || this.muted.has(id);
  }

  /** My mic track for one person: none while a booth wall is between us. */
  private trackFor(id: string): MediaStreamTrack | null {
    if (this.walledOff.has(id)) return null;
    return this.mic?.getAudioTracks()[0] ?? null;
  }

  /** True when someone is talking (for their glowing name tag). */
  speaking(id: string): boolean {
    const p = this.peers.get(id);
    if (!p || !p.analyser || this.silenced(id) || this.walledOff.has(id)) return false;
    p.level = this.levelOf(p.analyser, p.level);
    return p.level > 0.06;
  }

  connectedCount(): number {
    let n = 0;
    for (const p of this.peers.values()) if (p.pc.connectionState === 'connected') n++;
    return n;
  }

  private levelOf(a: AnalyserNode, prev: number): number {
    a.getByteTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const v = (this.buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.buf.length);
    // Rise fast, fall slowly, so the glow does not flicker between words.
    return rms > prev ? rms : prev * 0.92;
  }

  // --- who to talk to ---------------------------------------------------------------

  /**
   * Called a few times a second with everyone in the room and how far away
   * they are. Connects to the nearest, hangs up on the far, sets volumes.
   */
  update(people: Array<{ id: string; distance: number; hear?: boolean }>) {
    if (this.closed || !this.rtcOk) return;
    const byId = new Map(people.map((p) => [p.id, p.distance]));
    // Private booths: nobody outside hears in, nobody inside hears out. My
    // voice is not even sent to people on the other side of a booth wall.
    for (const person of people) {
      const walled = person.hear === false;
      if (walled === this.walledOff.has(person.id)) continue;
      if (walled) this.walledOff.add(person.id); else this.walledOff.delete(person.id);
      const peer = this.peers.get(person.id);
      if (peer) this.attachMic(peer, this.trackFor(person.id));
    }
    // Hang up on anyone gone or far away.
    for (const [id, p] of this.peers) {
      const d = byId.get(id);
      if (d === undefined || d > VOICE_DROP) this.hangUp(id, true);
      else {
        p.audio.volume = this.walledOff.has(id) ? 0 : voiceVolume(d);
      }
    }
    // Start connections (lower id calls) to the nearest, up to the limit.
    const wanted = people
      .filter((p) => p.distance <= VOICE_CONNECT)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, VOICE_MAX_PEERS);
    for (const p of wanted) {
      if (this.peers.has(p.id) || this.peers.size >= VOICE_MAX_PEERS) continue;
      if (this.me < p.id) this.call(p.id);
    }
  }

  private makePeer(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = new Audio();
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.muted = this.silenced(id);
    const peer: Peer = { id, pc, polite: this.me > id, makingOffer: false, ignoreOffer: false, audio, stream: null, analyser: null, level: 0, pending: [], timer: 0, warned: false };
    peer.timer = window.setTimeout(() => this.noteStalled(id), VOICE_CONNECT_TIMEOUT_MS);

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ t: 'rtc', to: id, c: candidate.toJSON() });
    };
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) this.send({ t: 'rtc', to: id, d: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
      } catch {
        // A later negotiation will retry.
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      peer.stream = stream;
      audio.srcObject = stream;
      if (this.unlocked) void audio.play().catch(() => {});
      this.listenTo(peer);
      this.onChange?.();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        window.clearTimeout(peer.timer);
        this.stalled.delete(id);
      }
      if (pc.connectionState === 'failed') {
        // Try once more to find a route (helps after a network change).
        try { pc.restartIce(); } catch { /* ignore */ }
        this.noteStalled(id);
      }
      if (pc.connectionState === 'closed') this.hangUp(id, false);
      this.onChange?.();
    };
    this.peers.set(id, peer);
    return peer;
  }

  /** A connection did not come up: tell the member (only when they are trying to talk). */
  private noteStalled(id: string) {
    const p = this.peers.get(id);
    if (!p || p.warned || this.closed || p.pc.connectionState === 'connected') return;
    if (this.micState !== 'on') { this.stalled.add(id); return; }
    p.warned = true;
    this.stalled.delete(id);
    this.onTrouble?.(id);
  }

  private call(id: string) {
    const peer = this.makePeer(id);
    const t = peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
    const track = this.trackFor(id);
    if (track) void t.sender.replaceTrack(track).catch(() => {});
  }

  private hangUp(id: string, tell: boolean) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    this.stalled.delete(id);
    window.clearTimeout(p.timer);
    p.pc.onicecandidate = null;
    p.pc.ontrack = null;
    p.pc.onnegotiationneeded = null;
    p.pc.onconnectionstatechange = null;
    try { p.pc.close(); } catch { /* ignore */ }
    p.audio.pause();
    p.audio.srcObject = null;
    if (tell) this.send({ t: 'rtc', to: id, bye: true });
    this.onChange?.();
  }

  // --- setup messages from others ----------------------------------------------------

  receive = async (msg: Record<string, unknown>, from: string) => {
    if (msg.t !== 'rtc' || msg.to !== this.me || this.closed || !this.rtcOk) return;
    if (msg.bye) { this.hangUp(from, false); return; }
    let peer = this.peers.get(from);
    const d = msg.d as RTCSessionDescriptionInit | undefined;
    const c = msg.c as RTCIceCandidateInit | undefined;
    if (!peer) {
      // Only an offer can open a new connection, and only within the limit.
      if (!d || d.type !== 'offer' || this.peers.size >= VOICE_MAX_PEERS + 2) return;
      peer = this.makePeer(from);
    }
    const p = peer;
    const pc = p.pc;
    try {
      if (d && (d.type === 'offer' || d.type === 'answer') && typeof d.sdp === 'string' && d.sdp.length < 20000) {
        const collision = d.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
        p.ignoreOffer = !p.polite && collision;
        if (p.ignoreOffer) return;
        await pc.setRemoteDescription(d);
        for (const cand of p.pending.splice(0)) await pc.addIceCandidate(cand).catch(() => {});
        if (d.type === 'offer') {
          // Answer with our mic (or silence) on the same audio line, both ways.
          const t = pc.getTransceivers()[0];
          if (t) {
            t.direction = 'sendrecv';
            await t.sender.replaceTrack(this.trackFor(from)).catch(() => {});
          }
          await pc.setLocalDescription();
          if (pc.localDescription) this.send({ t: 'rtc', to: from, d: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
        }
      } else if (c && typeof c === 'object') {
        if (!pc.remoteDescription) { p.pending.push(c); return; }
        try {
          await pc.addIceCandidate(c);
        } catch {
          if (!p.ignoreOffer) { /* a bad candidate is harmless; others will work */ }
        }
      }
    } catch {
      // A broken handshake: drop it; the next update will try again.
      this.hangUp(from, true);
    }
  };

  /**
   * Opens (or reopens) the engine. React may stop and restart the same
   * object (strict mode, fast refresh), so dispose is reversible.
   */
  start() {
    this.closed = false;
    this.unlocked = false;
    this.micLevelValue = 0;
    if (this.micState !== 'unsupported') this.micState = 'off';
  }

  dispose() {
    this.closed = true;
    for (const id of [...this.peers.keys()]) this.hangUp(id, true);
    this.stopMic();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
