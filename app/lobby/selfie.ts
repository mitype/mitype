// The selfie, in a canoe, at the wish circle or by the fire: who is in it, where
// everyone leans, and where the camera is. Nothing here is drawn; every device works the same picture out from the
// same few facts, so both people see the same viewfinder and get the same photo.
//
// Pure (no React, no three.js), so it can be tested.

import { bob, canoes, isCanoeSeat } from './canoes';
import { CANOE_SEAT, WATER_Y, seatOffset } from './forestPath';
import { DECK, WISH } from './gardenLayout';

/** How the picture is taken: metres and degrees. */
const AWAY = 0.95;
export const SELFIE_FOV = 71;
export const COUNT_MS = 3000;
/** The photo, in pixels: story size. */
export const PHOTO = { w: 1080, h: 1920 } as const;

/** What everyone does with their hands. */
export const SELFIE_POSES = [{ id: 'peace', name: 'Peace' }, { id: 'wave', name: 'Wave' }, { id: 'kiss', name: 'Kiss' }] as const;
export type SelfiePose = (typeof SELFIE_POSES)[number]['id'];
export const isPose = (v: unknown): v is SelfiePose => SELFIE_POSES.some((p) => p.id === v);

/** Places on the terrace made for a picture: where the holder stands, and which way (an angle in the x, z plane) the camera is from them. */
export const SPOTS: Readonly<Record<string, { x: number; z: number; y: number; a: number; near: number }>> = {
  'spot-circle': { x: WISH.x + 0.25, z: WISH.z + 0.1, y: 0, a: 0.72, near: 3.85 },
  'spot-fire': { x: 22.9, z: -4.05, y: DECK.height, a: Math.PI / 2 + 0.2, near: 3.6 },
};
/** The picture spot someone is standing (or sitting) at. */
export function spotNear(x: number, z: number): string | null {
  if (Math.hypot(x - WISH.x, z - WISH.z) < SPOTS['spot-circle'].near) return 'spot-circle';
  if (x > DECK.x0 - 0.2 && x < DECK.x1 + 0.2 && z > DECK.z0 - 0.2 && z < DECK.z1 + 0.2) return 'spot-fire';
  return null;
}

export interface Selfie {
  id: string;
  /** Who holds the camera, and which seat they are in (or the picture spot, see SPOTS). */
  holder: string;
  seat: string;
  /** Everyone in the picture, holder first. */
  people: string[];
  /** 1: the camera is at the front of the canoe, -1: at the back. */
  dir: 1 | -1;
  /** When the picture is taken (performance.now), once the button is pressed. */
  at: number | null;
  pose: SelfiePose;
}
export interface Place { x: number; /** The seat, or the floor for someone standing. */ y: number; z: number; sit: boolean; /** Body facing. */ r: number; hold: 'Left' | 'Right' | null; peace: 'Left' | 'Right'; lean: number; tilt: number }

/** One selfie at a time on this device. */
export const selfie: { now: Selfie | null; /** 0 to 1: how far everyone has moved into place. */ k: number; /** The finished photo covers the screen: nothing behind it needs drawing. */ card: boolean } = { now: null, k: 0, card: false };

/** Starts one. `seats`: everyone aboard with the seat they are in, the holder first. */
export function plan(id: string, seats: ReadonlyArray<{ who: string; seat: string }>): Selfie | null {
  const [me, ...rest] = seats;
  if (!me || !isCanoeSeat(me.seat)) return null;
  const off = (s: string) => { const [, slot, i] = s.split('-'); return seatOffset(Number(slot), Number(i)); };
  const mine = off(me.seat);
  const mean = rest.length ? rest.reduce((a, p) => a + off(p.seat), 0) / rest.length : -99;
  return { id, holder: me.who, seat: me.seat, people: seats.map((s) => s.who), dir: mine >= mean ? 1 : -1, at: null, pose: 'peace' };
}
/** Starts one on the terrace. */
export function planStanding(id: string, spot: string, holder: string): Selfie | null {
  return SPOTS[spot] ? { id, holder, seat: spot, people: [holder], dir: 1, at: null, pose: 'peace' } : null;
}
/** Checks one sent by somebody else. */
export function selfieFrom(msg: Record<string, unknown>, from: string, me: string): Selfie | null {
  const { id, s, p, d, o } = msg;
  if (typeof id !== 'string' || id.length > 60 || typeof s !== 'string' || s.length > 12 || !(isCanoeSeat(s) || Object.hasOwn(SPOTS, s))) return null;
  if (!Array.isArray(p) || p.length < 2 || p.length > 4 || !p.every((x) => typeof x === 'string' && x.length < 60) || (d !== 1 && d !== -1)) return null;
  if (p[0] !== from || !p.includes(me)) return null;
  return { id, holder: from, seat: s, people: [...(p as string[])], dir: d, at: null, pose: isPose(o) ? o : 'peace' };
}

/** The middle of the canoe the picture is taken in, and which way it points. */
function boat(s: Selfie, now: number): { x: number; z: number; a: number; o: number } {
  const spot = SPOTS[s.seat];
  // (three or four by the fire stand further forward, so the back row is clear of the bowl)
  if (spot) return { x: spot.x, z: spot.z, a: spot.a, o: s.seat === 'spot-fire' ? [0, 0, 0, 0.4, 0.95][s.people.length] ?? 0 : 0 };
  const [, slot, i] = s.seat.split('-');
  const at = canoes.boatNow(Number(slot), now);
  return { ...at, o: seatOffset(at.slot, Number(i)) };
}
/** Where someone is in the picture. */
export function placeOf(s: Selfie, who: string, now: number, t: number): Place | null {
  const n = s.people.indexOf(who);
  if (n < 0) return null;
  const b = boat(s, now);
  const alone = s.people.length === 1;
  const stand = SPOTS[s.seat];
  // the holder leans to one side, the next person comes in close over their other shoulder
  const back = (stand ? (s.people.length > 3 ? [0, 0.42, 0.95, 1.0] : s.people.length > 2 ? [0, 0.42, 0.50] : [0, 0.26]) : s.people.length > 2 ? [0, 0.42, 0.86, 0.92] : [0, 0.34])[n]; // (on your own you stand a little to one side, so the raised hand is in the picture too)
  const side = alone ? 0.13 : (s.people.length > 2 ? (stand ? (s.people.length > 3 ? [0.20, -0.29, -0.01, 0.64] : [0.03, -0.36, 0.40]) : [0.10, -0.33, 0.42, -0.62]) : stand ? [0.17, -0.21] : [0.17, -0.16])[n]; const up = [0, 0.03, 0.13, 0.16][n];
  const along = b.o - s.dir * back;
  const c = Math.cos(b.a); const d = Math.sin(b.a);
  const face = Math.PI / 2 - b.a + (s.dir < 0 ? Math.PI : 0);
  // to the left of the way they face
  const lx = Math.cos(face); const lz = -Math.sin(face);
  const inward = side > 0 ? 1 : -1;
  const base = stand ? stand.y : WATER_Y + CANOE_SEAT + up + bob(1.7, t).y;
  return {
    x: b.x + c * along + lx * side, z: b.z + d * along + lz * side, y: base, sit: !stand,
    r: face - (alone ? 0.05 : inward * 0.10),
    hold: n === 0 ? (side >= 0 ? 'Left' : 'Right') : null,
    peace: n === 0 ? (side >= 0 ? 'Right' : 'Left') : side < 0 ? 'Right' : 'Left',
    // (standing, a little lean goes a long way)
    lean: (n ? 0.16 : 0.05) * (stand ? 0.35 : 1), tilt: alone ? 0.04 : inward * (n ? 0.09 : 0.07) * (stand ? 0.4 : 1),
  };
}
/** Where the camera is, and what it looks at. `t` in seconds, for the small movements of a hand. */
export function lensOf(s: Selfie, now: number, t: number): { x: number; y: number; z: number; tx: number; ty: number; tz: number } {
  const b = boat(s, now);
  const c = Math.cos(b.a); const d = Math.sin(b.a);
  // as far as an arm reaches: any further and the hand holding the camera would be in the picture
  const far = AWAY + (s.people.length > 2 ? 0.08 : 0);
  const along = b.o + s.dir * far;
  const stand = SPOTS[s.seat]; const y = stand ? stand.y + 0.80 : WATER_Y + CANOE_SEAT + bob(1.7, t).y;
  const hand = 0.008 * Math.sin(t * 0.9) + 0.005 * Math.sin(t * 2.1);
  const back = b.o - s.dir * 0.4;
  return {
    x: b.x + c * along - d * hand, z: b.z + d * along + c * hand, y: y + 0.90 + 0.006 * Math.sin(t * 1.3),
    // aimed a little over their heads, so the forest fills the top of the picture
    tx: b.x + c * back, tz: b.z + d * back, ty: y + 0.82,
  };
}

/** The size of the story shaped window on a screen, in pixels. */
export function windowOn(w: number, h: number): { w: number; h: number } {
  const high = Math.min(h * 0.77, w * 0.92 * (16 / 9));
  return { w: (high * 9) / 16, h: high };
}
/** The field of view the whole screen needs, so the window shows exactly what the photo will. */
export function screenFov(w: number, h: number): number {
  return (2 * Math.atan(Math.tan((SELFIE_FOV * Math.PI) / 360) * (h / windowOn(w, h).h)) * 180) / Math.PI;
}
