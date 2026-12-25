// Tonight's real sky: the moon as it looks tonight, and the meteor showers of
// the year on their real nights. Pure (dates in, numbers out), so it can be tested.

const DAY = 86400000;
/** A new moon: 18:14 UTC, 6 January 2000. */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const MONTH = 29.530588853;

/** How far through its month the moon is: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonAge(when: Date): number {
  const days = (when.getTime() - NEW_MOON) / DAY;
  // the moon runs a little fast and slow through the month
  const m = ((days / MONTH) % 1 + 1) % 1;
  const anomaly = ((when.getTime() - Date.UTC(2000, 0, 19, 23, 0)) / DAY / 27.55455) * 2 * Math.PI;
  const year = ((when.getTime() - Date.UTC(2000, 0, 3)) / DAY / 365.2596) * 2 * Math.PI;
  return (((m + (6.29 * Math.sin(anomaly) - 1.9 * Math.sin(year)) / 360) % 1) + 1) % 1;
}
/** How much of its face is lit, 0 to 1. */
export function moonLight(when: Date): number { return (1 - Math.cos(moonAge(when) * 2 * Math.PI)) / 2; }
/** Which way sunlight falls on it, seen from here: x to the right, y up, z toward you. */
export function moonSun(when: Date): [number, number, number] {
  const a = moonAge(when) * 2 * Math.PI;
  const [x, y, z] = [Math.sin(a) * 0.96, -Math.sin(a) * 0.28, -Math.cos(a)];
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

export interface Shower { name: string; /** Month and day of its best night. */ month: number; day: number; /** Nights either side that still count. */ near: number; /** Seconds between meteors, on average. */ every: number }
export const SHOWERS: readonly Shower[] = [
  { name: 'Quadrantids', month: 1, day: 3, near: 1, every: 7 },
  { name: 'Lyrids', month: 4, day: 22, near: 1, every: 11 },
  { name: 'Eta Aquariids', month: 5, day: 6, near: 1, every: 9 },
  { name: 'Perseids', month: 8, day: 12, near: 2, every: 6 },
  { name: 'Orionids', month: 10, day: 21, near: 1, every: 11 },
  { name: 'Leonids', month: 11, day: 17, near: 1, every: 11 },
  { name: 'Geminids', month: 12, day: 14, near: 1, every: 5 },
  { name: 'Ursids', month: 12, day: 22, near: 1, every: 12 },
];
/** The shower that is out tonight, if any. After midnight still counts as the night before. */
export function showerOn(when: Date): Shower | null {
  const d = new Date(when.getTime() - 6 * 3600000);
  for (const s of SHOWERS) {
    const peak = new Date(d.getFullYear(), s.month - 1, s.day);
    if (Math.abs(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - peak.getTime()) <= s.near * DAY + 3600000) return s;
  }
  return null;
}
/** On an ordinary night, one now and then. */
export const ORDINARY_EVERY = 47;

const h = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
export interface Meteor { /** 0 to 1 along its path, or below 0 when there is none. */ k: number; from: [number, number, number]; to: [number, number, number] }
/** The meteor in the sky `t` seconds in. */
export function meteorAt(t: number, every: number): Meteor {
  const i = Math.floor(t / every);
  // never quite regular
  const start = i * every + h(i) * every * 0.7;
  const long = 0.55 + 0.6 * h(i + 50);
  const k = (t - start) / long;
  const a = h(i + 9) * 6.283;
  const up = 0.45 + 0.4 * h(i + 21);
  const turn = (h(i + 33) < 0.5 ? -1 : 1) * (0.35 + 0.35 * h(i + 41));
  const spot = (az: number, y: number): [number, number, number] => { const f = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(az) * f, y, Math.sin(az) * f]; };
  return { k: k >= 0 && k < 1 ? k : -1, from: spot(a, up), to: spot(a + turn, up - 0.22 - 0.15 * h(i + 63)) };
}

/** Shader code for a meteor: needs `uniform float shoot; uniform vec3 shootA; uniform vec3 shootB;`. */
export const METEOR_GLSL = /* glsl */ `
vec3 meteor(vec3 r) {
  if (shoot < 0.0 || shoot >= 1.0) return vec3(0.0);
  vec3 head = normalize(mix(shootA, shootB, shoot)); vec3 dir = normalize(shootB - shootA);
  vec3 s = r - head; float back = dot(s, -dir); float side = length(s + dir * back);
  float tail = smoothstep(0.24, 0.0, back) * step(0.0, back);
  return smoothstep(0.0030 * (0.3 + tail), 0.0, side) * tail * tail * sin(shoot * 3.14) * vec3(2.4, 2.5, 2.7);
}`;
