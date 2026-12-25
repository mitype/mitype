// The canoe rides. There is no server steering the canoes: a ride is just
// "canoe 1 left the dock 40 seconds ago", and every device works out from that
// where the canoe is. Whoever starts a ride tells the others, and riders repeat
// it every few seconds so people who arrive later see it too.
//
// Pure (no React, no three.js), so the tests can run whole rides.

import { ALONGSIDE, CANOES, CANOE_SEAT, WATER_Y, canoeAt, canoeSeat, canoeTrack, rideDistance, rideSeconds, type SeatSpot, type TrackPoint } from './forestPath';
import type { Seat } from './lobbyMath';

/** A fresh canoe glides in once the last one is this far away (metres), over this many seconds. */
const NEXT_AFTER = 13;
const NEXT_GLIDE = 6;
/** Seconds between two canoes leaving the dock. */
export const LEAVE_GAP = 8;
/** Back at the dock, you are helped out after this long (seconds). */
export const ASHORE_AFTER = 40;
const MOST_RIDES = 10;

export interface Ride {
  id: string;
  slot: number;
  /** When it left (this device's clock, ms). */
  start: number;
  /** It left from alongside the waiting canoe (a second trip round). */
  again: boolean;
  /** When anyone aboard last said so. */
  heard: number;
  /** Another canoe was still alongside when it came home, so it stops outside that one (set as it arrives). */
  outside?: number;
  /** Metres further out than usual that a second trip began. */
  apart?: number;
}
export type CanoeStage = 'moored' | 'riding' | 'back';

/** Seats in the two waiting canoes: ordinary seats, so sitting down in one works like any chair. */
export const CANOE_SEATS: Seat[] = CANOES.flatMap((c) => Array.from({ length: c.seats }, (_, i) => {
  const s = canoeSeat({ x: c.x, z: c.z, a: 0 }, c.id, i);
  return { id: `canoe-${c.id}-${i}`, x: s.x, z: s.z, r: s.r, height: WATER_Y + CANOE_SEAT, exitX: s.x, exitZ: 88.9 };
}));
export const isCanoeSeat = (id: string) => id.startsWith('canoe-');
const partsOf = (id: string): [number, number] => { const [, a, b] = id.split('-'); return [Number(a), Number(b)]; };

function smooth(t: number): number { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); }

export class Canoes {
  rides: Ride[] = [];
  /** The ride this member is on. */
  mine: string | null = null;
  private seq = 0;

  private seconds(r: Ride, now: number): number { return Math.max(0, (now - r.start) / 1000); }
  find(id: string | null): Ride | undefined { return id ? this.rides.find((r) => r.id === id) : undefined; }

  /** Where a ride's canoe is now. */
  place(r: Ride, now: number): TrackPoint {
    const sec = this.seconds(r, now);
    const p = canoeAt(r.slot, sec);
    const home = smooth((sec - rideSeconds(r.slot) + 12) / 11);
    if (home > 0) {
      r.outside ??= this.rides.filter((o) => o !== r && o.slot === r.slot && o.start < r.start && this.landing(o, now)).length;
      if (r.outside) return { x: p.x, z: p.z + 1.45 * r.outside * home, a: p.a };
    }
    if (!r.again) return p;
    return { x: p.x, z: p.z + (ALONGSIDE + (r.apart ?? 0)) * (1 - smooth(rideDistance(r.slot, sec) / 5.5)), a: p.a };
  }
  stage(r: Ride, now: number): CanoeStage { return this.seconds(r, now) >= rideSeconds(r.slot) ? 'back' : 'riding'; }
  /** 0 to 1 along the river. */
  progress(r: Ride, now: number): number { return rideDistance(r.slot, this.seconds(r, now)) / canoeTrack(r.slot).length; }

  /** The canoe waiting in a slot: 0 while there is none, up to 1 when it is moored and can be boarded. */
  moored(slot: number, now: number): number {
    let k = 1;
    for (const r of this.rides) {
      if (r.slot !== slot || r.again) continue;
      const sec = this.seconds(r, now);
      if (rideDistance(slot, sec) >= NEXT_AFTER + 40) continue;
      // seconds since it was far enough away
      let far = 0;
      for (let s = 0; s <= sec; s += 0.5) if (rideDistance(slot, s) >= NEXT_AFTER) { far = sec - s; break; }
      k = Math.min(k, smooth(far / NEXT_GLIDE));
    }
    return k;
  }
  /** Where the waiting canoe is while it glides in. */
  mooredAt(slot: number, now: number): TrackPoint {
    const c = CANOES[slot];
    const k = this.moored(slot, now);
    return { x: c.x - (1 - k) * 2.5, z: c.z + (1 - k) * 5, a: 0 };
  }

  /** Coming in to the dock, or back beside it with people still aboard. */
  private landing(r: Ride, now: number): boolean {
    return this.seconds(r, now) > rideSeconds(r.slot) - 14 && now - r.heard < 9000;
  }
  /** Seconds until the canoe in `slot` may leave (0: now). It never sets off through one that has just left. */
  wait(now: number): number {
    let w = 0;
    for (const r of this.rides) w = Math.max(w, LEAVE_GAP - (now - r.start) / 1000);
    return Math.max(0, w);
  }
  /** Another canoe is beside the dock, right where the one in `slot` would push off. */
  blocked(slot: number, now: number): boolean {
    return this.rides.some((r) => r.id !== this.mine && (slot === 0 || r.slot === 1) && this.landing(r, now));
  }

  /** This member starts the canoe they are sitting in. Returns the message for everyone else. */
  leave(slot: number, me: string, now: number): Record<string, unknown> | null {
    if (this.wait(now) > 0 || this.blocked(slot, now) || this.moored(slot, now) < 1) return null;
    const id = `${me.slice(0, 8)}-${slot}-${Math.floor(now)}-${++this.seq}`;
    this.rides.push({ id, slot, start: now, again: false, heard: now });
    this.mine = id;
    return { t: 'canoe', id, b: slot, e: 0 };
  }
  /** Round again, with everyone still aboard. */
  again(me: string, now: number): Record<string, unknown> | null {
    const old = this.find(this.mine);
    if (!old || this.stage(old, now) !== 'back' || this.wait(now) > 0 || this.blocked(old.slot, now)) return null;
    const id = `${me.slice(0, 8)}-${old.slot}-${Math.floor(now)}-${++this.seq}`;
    this.replace(old.id, { id, slot: old.slot, start: now, again: true, heard: now });
    return { t: 'canoe', id, b: old.slot, e: 0, old: old.id };
  }
  private replace(old: string, next: Ride) {
    next.apart = 1.45 * (this.find(old)?.outside ?? 0);
    this.rides = [...this.rides.filter((r) => r.id !== old), next];
    if (this.mine === old) this.mine = next.id;
  }

  /** Said again every few seconds while aboard, for people who have just arrived. */
  beat(now: number): Record<string, unknown> | null {
    const r = this.find(this.mine);
    if (!r) return null;
    r.heard = now;
    return { t: 'canoe', id: r.id, b: r.slot, e: Math.round(now - r.start), g: r.again ? 1 : 0 };
  }

  /** News of a ride from someone else. `seat`: the canoe seat this member is sitting in, if any. */
  hear(msg: Record<string, unknown>, now: number, seat: string | null): void {
    if (msg.t !== 'canoe') return;
    const { id, b, e, old } = msg;
    if (typeof id !== 'string' || id.length > 60 || (b !== 0 && b !== 1)) return;
    if (typeof e !== 'number' || !Number.isFinite(e) || e < 0 || e > (rideSeconds(b) + ASHORE_AFTER + 20) * 1000) return;
    const have = this.find(id);
    const start = now - e;
    if (have) {
      have.heard = now;
      // clocks drift apart a little: ease toward what the others say
      if (Math.abs(start - have.start) > 400) have.start += (start - have.start) * 0.35;
      return;
    }
    if (typeof old === 'string' && this.find(old)) { this.replace(old, { id, slot: b, start, again: true, heard: now }); return; }
    if (this.rides.length >= MOST_RIDES) return;
    this.rides.push({ id, slot: b, start, again: msg.g === 1, heard: now });
    // the canoe I am sitting in has just been started by someone aboard
    if (seat && !this.mine && partsOf(seat)[0] === b && e < 3000 && msg.g !== 1) this.mine = id;
  }

  /** Forgets rides that are over and empty. */
  tidy(now: number): void {
    this.rides = this.rides.filter((r) => r.id === this.mine || (now - r.heard < 20000 && this.seconds(r, now) < rideSeconds(r.slot) + ASHORE_AFTER + 20) || (this.stage(r, now) === 'riding' && this.seconds(r, now) < 25));
  }
  ashore(): void { this.mine = null; this.turned = false; this.turn = 0; }

  /** Turned round in your seat, to face the people behind you (0 to 1 on the way round). */
  turned = false;
  private turn = 0;
  /** Which way you face, seconds passing: added to the way the seat faces. */
  facing(dt: number): number {
    const to = this.turned ? 1 : 0;
    this.turn += Math.max(-dt / 1.1, Math.min(dt / 1.1, to - this.turn));
    return Math.PI * smooth(this.turn);
  }
  /** Leaving the club: forget everything. */
  reset(): void { this.rides = []; this.mine = null; this.taken = null; this.turned = false; this.turn = 0; this.held.clear(); }

  /** Where a canoe seat is right now, for the member sitting in it. */
  seatNow(seat: string, now: number): SeatSpot {
    const [slot, i] = partsOf(seat);
    const r = this.find(this.mine);
    return canoeSeat(r ? this.place(r, now) : this.mooredAt(slot, now), r ? r.slot : slot, i);
  }

  /** The canoe this member is in (or the one waiting in `slot`). */
  boatNow(slot: number, now: number): TrackPoint & { slot: number } {
    const r = this.find(this.mine);
    return r ? { ...this.place(r, now), slot: r.slot } : { ...this.mooredAt(slot, now), slot };
  }
  /** Which canoe seat someone is drawn in, if any. */
  seatHeld(who: string): string | null { const h = this.held.get(who); return h ? `canoe-${h.slot}-${h.seat}` : null; }

  /** The seat this member is in, so nobody else is ever drawn sitting in it. */
  taken: string | null = null;
  private readonly held = new Map<string, { ride: string | null; slot: number; seat: number }>();

  /**
   * The canoe seat of someone else, from the place they last sent. Their news
   * is always a little old, and the canoe has moved on since, so it is matched
   * against where the canoe was `when` they sent it. Once matched they keep
   * that seat, and are drawn in it exactly.
   */
  seatOf(who: string, x: number, z: number, when: number, now: number): SeatSpot | null {
    const [mySlot, mySeat] = this.taken ? partsOf(this.taken) : [-1, -1];
    const at = (ride: string | null, slot: number, t: number): TrackPoint | null => {
      if (!ride) return this.moored(slot, now) > 0.98 ? { x: CANOES[slot].x, z: CANOES[slot].z, a: 0 } : null;
      const r = this.find(ride);
      return r ? this.place(r, t) : null;
    };
    const off = (ride: string | null, slot: number, seat: number) => {
      const p = at(ride, slot, when);
      if (!p) return Infinity;
      const s = canoeSeat(p, slot, seat);
      return Math.hypot(s.x - x, s.z - z);
    };
    let h = this.held.get(who);
    // their canoe set off, or went round again: same seat, new ride
    if (h && off(h.ride, h.slot, h.seat) > 2.2) {
      const { slot, seat } = h;
      const next = this.rides.find((r) => r.slot === slot && off(r.id, slot, seat) < 2.2);
      h = next ? { ride: next.id, slot, seat } : undefined;
      if (h) this.held.set(who, h); else this.held.delete(who);
    }
    if (!h) {
      let bestD = 2.4;
      const look = (ride: string | null, slot: number) => {
        const mine = slot === mySlot && ride === this.mine;
        for (let i = 0; i < CANOES[slot].seats; i++) {
          if (mine && i === mySeat) continue;
          const d = off(ride, slot, i);
          if (d < bestD) { bestD = d; h = { ride, slot, seat: i }; }
        }
      };
      for (const r of this.rides) look(r.id, r.slot);
      for (const c of CANOES) look(null, c.id);
      if (!h) return null;
      this.held.set(who, h);
    }
    const p = at(h.ride, h.slot, now);
    return p ? canoeSeat(p, h.slot, h.seat) : null;
  }
  /** They stood up, or left. */
  release(who: string): void { this.held.delete(who); }

  /** Canoe seats nobody can take right now (the canoe has just left). */
  away(now: number): string[] {
    return CANOE_SEATS.filter((s) => this.moored(partsOf(s.id)[0], now) < 0.98).map((s) => s.id);
  }
}

/** The river as this device sees it. */
export const canoes = new Canoes();

/** How a canoe rides the water: metres up and down, and tilt (radians). */
export function bob(seed: number, t: number): { y: number; roll: number; pitch: number } {
  return {
    y: 0.014 * Math.sin(t * 0.9 + seed) + 0.007 * Math.sin(t * 1.7 + seed * 2.3),
    roll: 0.013 * Math.sin(t * 0.72 + seed * 1.3) + 0.005 * Math.sin(t * 1.9 + seed),
    pitch: 0.007 * Math.sin(t * 0.61 + seed * 0.7),
  };
}
