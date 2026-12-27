// The choosing part of dm.ts, kept free of imports so it can be tested alone.

export interface DmRow {
  id: string;
  participant_ids: string[] | null;
  kind?: string | null;
  status?: string | null;
  created_at?: string | null;
  hidden_for_user_ids?: string[] | null;
}

/** True for a one to one conversation, never a group or a room. */
export function isDirect(row: DmRow): boolean {
  return (row.kind ?? 'dm') === 'dm' && new Set(row.participant_ids ?? []).size === 2;
}

/**
 * The one to one conversation between two members. When an older bug left more
 * than one, an approved one wins, then a waiting one, then the oldest.
 */
export function pickDm<T extends DmRow>(rows: T[], me: string, them: string): T | null {
  const rank = (r: T) => (r.status === 'approved' ? 0 : r.status === 'denied' ? 2 : 1);
  const found = rows.filter((r) => isDirect(r) && (r.participant_ids ?? []).includes(me) && (r.participant_ids ?? []).includes(them));
  found.sort((a, b) => rank(a) - rank(b) || (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  return found[0] ?? null;
}
