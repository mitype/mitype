// Seven Oaks perks: style members earn by coming back, playing and winning.
//
// Counts come from the seven_oaks_stats table (see supabase-seven-oaks.sql):
// different days visited, games finished, games won against other people.
// Pure, so the tests can check it.

export interface ClubStats {
  visit_days: number;
  games: number;
  wins: number;
}

export const NO_STATS: ClubStats = { visit_days: 0, games: 0, wins: 0 };

export type PerkId = 'neon' | 'gold-tag' | 'green-tag' | 'drink';

export interface Perk {
  id: PerkId;
  title: string;
  what: string;
  /** How to earn it. */
  need: string;
  stat: keyof ClubStats;
  goal: number;
}

export const PERKS: readonly Perk[] = [
  { id: 'neon', title: 'Neon colours', what: 'Five glowing colours for your clothes and hair.', need: 'Visit on 3 different days', stat: 'visit_days', goal: 3 },
  { id: 'gold-tag', title: 'Gold name tag', what: 'Your @name glows gold over your head.', need: 'Finish 5 games', stat: 'games', goal: 5 },
  { id: 'green-tag', title: 'Emerald name tag', what: 'Your @name glows Seven Oaks green.', need: 'Win 3 games against other members', stat: 'wins', goal: 3 },
  { id: 'drink', title: 'The Seven Oaks Old Fashioned', what: 'The house drink, glowing gold in your hand.', need: 'Visit on 10 different days', stat: 'visit_days', goal: 10 },
];

export function cleanStats(raw: unknown): ClubStats {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { visit_days: n(r.visit_days), games: n(r.games), wins: n(r.wins) };
}

export function earned(stats: ClubStats): Set<PerkId> {
  return new Set(PERKS.filter((p) => stats[p.stat] >= p.goal).map((p) => p.id));
}

/** Progress toward a perk, for the progress bar: [have, goal]. */
export function progressOf(perk: Perk, stats: ClubStats): [number, number] {
  return [Math.min(stats[perk.stat], perk.goal), perk.goal];
}

/** Perks earned in `after` that were not earned in `before` (to celebrate them). */
export function newlyEarned(before: ClubStats, after: ClubStats): Perk[] {
  const had = earned(before);
  return PERKS.filter((p) => !had.has(p.id) && after[p.stat] >= p.goal);
}

export type TagTone = 'gold' | 'green';
export const TAG_TONES: readonly TagTone[] = ['gold', 'green'];
export const TONE_PERK: Record<TagTone, PerkId> = { gold: 'gold-tag', green: 'green-tag' };
