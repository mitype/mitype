// Seven Oaks social spaces: private booths, conversation tables, the first
// visit guide, and finding the person under a tap. Pure (no React, no
// three.js), so the tests can check it.

import { LOUNGES } from './clubLayout';
import { BOOTHS } from './games/stations';
import { inCanoe, sameCanoe } from './forestPath';

// --- private booths --------------------------------------------------------------
// Inside a booth, only people in the same booth hear your voice and read your
// chat, and you only hear them. Walking out puts you back in the room.

export interface BoothZone { id: string; x0: number; x1: number; z0: number; z1: number; sign: { x: number; y: number; z: number; r: number } }

export const BOOTH_ZONES: readonly BoothZone[] = [
  ...LOUNGES.map((l, i) => ({
    id: `lounge-${i}`,
    x0: 7.1, x1: 11.7, z0: l.sofa.z - 1.65, z1: l.sofa.z + 1.65,
    // on the right wall, above the sofa
    sign: { x: 11.9, y: 2.15, z: l.sofa.z, r: -Math.PI / 2 },
  })),
  ...BOOTHS.map((b, i) => ({
    id: `corner-${i}`,
    x0: b.table.x - 2.3, x1: b.table.x + 2.3, z0: 17.4, z1: 20.8,
    // on the front wall, above the sectional
    sign: { x: b.table.x, y: 2.15, z: 20.9, r: Math.PI },
  })),
];

/** The booth someone is in, or null in the open room. */
export function boothAt(x: number, z: number): string | null {
  for (const b of BOOTH_ZONES) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.id;
  return null;
}

/** Can two people hear each other (voice) and read each other's chat? */
export function canHear(ax: number, az: number, bx: number, bz: number): boolean {
  // a canoe is private too: only the people sitting in it hear each other
  const a = inCanoe(ax, az);
  const b = inCanoe(bx, bz);
  if (a || b) return a && b && sameCanoe(ax, az, bx, bz);
  return boothAt(ax, az) === boothAt(bx, bz);
}

// --- conversation tables ------------------------------------------------------------
// A few tables carry a topic card, so people know where to stand and what to
// talk about. The topics change every week.

export interface TopicTable { id: string; x: number; z: number; high: boolean }

export const TOPIC_TABLES: readonly TopicTable[] = [
  { id: 'pit', x: 0, z: 2.4, high: false },
  { id: 'high-left', x: -4.6, z: 1.0, high: true },
  { id: 'high-right', x: 4.6, z: 1.0, high: true },
];
/** The round high top tables: radius and height. */
export const HIGH_TABLE = { r: 0.42, h: 1.06 } as const;

export interface Topic { title: string; starters: readonly [string, string, string] }

export const TOPICS: readonly Topic[] = [
  { title: 'Music', starters: ['What song is on repeat for you right now?', 'Best concert you have ever been to?', 'Which album would you take to a desert island?'] },
  { title: 'Business and side hustles', starters: ['What are you building right now?', 'Best business advice you ever got?', 'What would you start with a weekend and a laptop?'] },
  { title: 'Books', starters: ['What are you reading right now?', 'A book that changed how you think?', 'Which book should be a movie?'] },
  { title: 'Travel', starters: ['Best trip you have ever taken?', 'Where are you going next?', 'A place everyone should see once?'] },
  { title: 'Food', starters: ['Best thing you ate this month?', 'What is your go to dish to cook?', 'Hidden gem restaurant in your city?'] },
  { title: 'Movies and shows', starters: ['What are you watching right now?', 'A movie you could watch again and again?', 'Most underrated show?'] },
  { title: 'Sports', starters: ['Who is your team?', 'Best game you ever watched live?', 'Which sport would you go pro in?'] },
  { title: 'Tech', starters: ['Favorite app on your phone?', 'What tech do you wish existed?', 'Best gadget you own?'] },
  { title: 'Art and design', starters: ['Who is an artist you love?', 'What do you create?', 'Favorite museum or gallery?'] },
  { title: 'Fitness', starters: ['How do you stay active?', 'Morning workout or evening?', 'A goal you are training for?'] },
  { title: 'Fashion', starters: ['How would you describe your style?', 'Best thrift or vintage find?', 'A trend you love?'] },
  { title: 'Gaming', starters: ['What are you playing right now?', 'First game you ever loved?', 'Best game of all time?'] },
];

const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;

/** The topic on each table this week (different topics on different tables). */
export function topicsFor(ms: number): Topic[] {
  const week = Math.floor(ms / WEEK_MS);
  return TOPIC_TABLES.map((_, i) => TOPICS[(week * TOPIC_TABLES.length + i) % TOPICS.length]);
}

/** Today's starter question for a topic. */
export function starterFor(topic: Topic, ms: number): string {
  return topic.starters[Math.floor(ms / DAY_MS) % topic.starters.length];
}

// --- first visit guide ------------------------------------------------------------------

export interface GuideSpot { key: 'bar' | 'stage' | 'games'; label: string; x: number; z: number }

export const GUIDE_SPOTS: readonly GuideSpot[] = [
  { key: 'bar', label: 'The bar', x: -7.9, z: 0.6 },
  { key: 'stage', label: 'The stage', x: 0, z: -3.0 },
  { key: 'games', label: 'Games', x: -3.7, z: 13.8 },
];
/** A beacon goes out once you get this close. */
export const GUIDE_REACHED = 2.6;
/** The guide stays up this long at most (ms). */
export const GUIDE_MS = 4 * 60 * 1000;

/** Chevrons on the floor from `from` toward `to`: every `step` metres, up to `max`. */
export function guideTrail(fromX: number, fromZ: number, toX: number, toZ: number, step = 1.1, max = 7): Array<{ x: number; z: number; r: number }> {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return [];
  const ux = dx / len;
  const uz = dz / len;
  const r = Math.atan2(ux, uz);
  const out: Array<{ x: number; z: number; r: number }> = [];
  for (let d = 1.2; d < Math.min(len - 1, max); d += step) out.push({ x: fromX + ux * d, z: fromZ + uz * d, r });
  return out;
}

// --- tapping a person ------------------------------------------------------------------

/** Someone on screen: where their feet and head land, and how near they are. */
export interface OnScreen { id: string; footX: number; footY: number; headX: number; headY: number; depth: number; pxPerMetre: number }

/** The person under a tap, if any (the nearest when several overlap). */
export function personAt(people: readonly OnScreen[], x: number, y: number): string | null {
  let best: OnScreen | null = null;
  for (const p of people) {
    if (p.depth <= 0) continue;
    const top = Math.min(p.headY, p.footY);
    const bottom = Math.max(p.headY, p.footY);
    const pad = Math.max(10, p.pxPerMetre * 0.12);
    if (y < top - pad || y > bottom + pad) continue;
    const t = bottom === top ? 0 : (y - p.headY) / (p.footY - p.headY);
    const cx = p.headX + (p.footX - p.headX) * Math.min(1, Math.max(0, t));
    const half = Math.max(24, p.pxPerMetre * 0.32);
    if (Math.abs(x - cx) > half) continue;
    if (!best || p.depth < best.depth) best = p;
  }
  return best ? best.id : null;
}
