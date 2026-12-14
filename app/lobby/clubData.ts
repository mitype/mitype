// Seven Oaks data: perks, the bowling leaderboard, reminders, invites,
// profile cards, messaging, blocking and reporting. Every call fails softly
// (the club keeps working if a table is missing), and none of them throw.

import { supabase } from '../lib/supabaseClient';
import { cleanStats, type ClubStats } from './clubPerks';

/** A local test seat key looks like "<user id>~2"; the account is the part before it. */
export const accountOf = (id: string) => id.split('~')[0];

// --- perks ---------------------------------------------------------------------------

/** Counts today's visit and returns the member's stats (null if not set up yet). */
export async function recordVisit(): Promise<ClubStats | null> {
  try {
    const { data, error } = await supabase.rpc('seven_oaks_visit');
    return error || !data ? null : cleanStats(data);
  } catch {
    return null;
  }
}

/** Records a finished game (and a bowling score); returns the new stats. */
export async function recordGame(won: boolean, bowling: number | null): Promise<ClubStats | null> {
  try {
    const { data, error } = await supabase.rpc('seven_oaks_game', { p_won: won, p_bowling: bowling });
    return error || !data ? null : cleanStats(data);
  } catch {
    return null;
  }
}

// --- leaderboard ---------------------------------------------------------------------

export interface Board {
  top: Array<{ username: string; score: number }>;
  champion: { userId: string; username: string; score: number } | null;
}

export const EMPTY_BOARD: Board = { top: [], champion: null };

export async function loadBoard(): Promise<Board> {
  try {
    const { data, error } = await supabase.rpc('seven_oaks_board');
    if (error || !data || typeof data !== 'object') return EMPTY_BOARD;
    const d = data as { top?: unknown; champion?: unknown };
    const top = Array.isArray(d.top)
      ? d.top
        .map((r) => r as { username?: unknown; score?: unknown })
        .filter((r) => typeof r.username === 'string' && typeof r.score === 'number')
        .slice(0, 5)
        .map((r) => ({ username: r.username as string, score: r.score as number }))
      : [];
    const c = d.champion as { user_id?: unknown; username?: unknown; score?: unknown } | null;
    const champion = c && typeof c.user_id === 'string' && typeof c.username === 'string' && typeof c.score === 'number'
      ? { userId: c.user_id, username: c.username, score: c.score }
      : null;
    return { top, champion };
  } catch {
    return EMPTY_BOARD;
  }
}

// --- Friday night reminders ----------------------------------------------------------

export async function hasReminder(userId: string): Promise<boolean> {
  try {
    const { data } = await supabase.from('seven_oaks_reminders').select('user_id').eq('user_id', accountOf(userId)).maybeSingle();
    return !!data;
  } catch {
    return false;
  }
}

/** Turns the reminder on or off. Resolves to true when it worked. */
export async function setReminder(userId: string, on: boolean): Promise<boolean> {
  try {
    const id = accountOf(userId);
    const { error } = on
      ? await supabase.from('seven_oaks_reminders').upsert({ user_id: id }, { onConflict: 'user_id', ignoreDuplicates: true })
      : await supabase.from('seven_oaks_reminders').delete().eq('user_id', id);
    return !error;
  } catch {
    return false;
  }
}

// --- profile cards -------------------------------------------------------------------

export interface Card {
  userId: string;
  username: string;
  bio: string;
  avatar: string | null;
  categories: string[];
  /** Categories you both have. */
  shared: string[];
}

export async function loadCard(personId: string, myId: string): Promise<Card | null> {
  try {
    const them = accountOf(personId);
    const me = accountOf(myId);
    const { data } = await supabase
      .from('profiles')
      .select('user_id, username, bio, avatar_url, categories')
      .in('user_id', them === me ? [them] : [them, me]);
    const rows = (data ?? []) as Array<{ user_id: string; username: string | null; bio: string | null; avatar_url: string | null; categories: string[] | null }>;
    const p = rows.find((r) => r.user_id === them);
    if (!p || !p.username) return null;
    const mine = new Set(rows.find((r) => r.user_id === me)?.categories ?? []);
    const cats = (p.categories ?? []).filter((c) => typeof c === 'string');
    const avatar = typeof p.avatar_url === 'string' && /^https:\/\//.test(p.avatar_url) ? p.avatar_url : null;
    return {
      userId: them,
      username: p.username,
      bio: (p.bio ?? '').trim().slice(0, 220),
      avatar,
      categories: cats.slice(0, 4),
      shared: them === me ? [] : cats.filter((c) => mine.has(c)).slice(0, 3),
    };
  } catch {
    return null;
  }
}

// --- messaging ------------------------------------------------------------------------

/**
 * Makes sure there is a conversation with this member (a message request if
 * new, the same as Message on their profile). True when ready.
 */
export async function ensureConversation(myId: string, personId: string): Promise<boolean> {
  try {
    const me = accountOf(myId);
    const them = accountOf(personId);
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .contains('participant_ids', [me, them])
      .maybeSingle();
    if (!existing) {
      const { error } = await supabase.from('conversations').insert({ participant_ids: [me, them], initiated_by: me, status: 'pending' });
      if (error) return false;
      await supabase.from('matches').upsert({ user_id: me, target_user_id: them, direction: 'right' });
    }
    return true;
  } catch {
    return false;
  }
}

/** Friends to invite: people you already have an open conversation with. */
export interface Friend { conversationId: string; userId: string; username: string }

export async function loadFriends(myId: string): Promise<Friend[]> {
  try {
    const me = accountOf(myId);
    const { data: convos } = await supabase
      .from('conversations')
      .select('id, participant_ids, status, kind, updated_at')
      .contains('participant_ids', [me])
      .eq('status', 'approved')
      .order('updated_at', { ascending: false })
      .limit(60);
    const pairs: Array<{ id: string; other: string }> = [];
    for (const c of (convos ?? []) as Array<{ id: string; participant_ids: string[]; kind?: string | null }>) {
      if ((c.kind ?? 'dm') !== 'dm' || !Array.isArray(c.participant_ids) || c.participant_ids.length !== 2) continue;
      const other = c.participant_ids.find((p) => p !== me);
      if (other) pairs.push({ id: c.id, other });
    }
    if (pairs.length === 0) return [];
    const { data: people } = await supabase.from('profiles').select('user_id, username').in('user_id', pairs.map((p) => p.other));
    const names = new Map(((people ?? []) as Array<{ user_id: string; username: string | null }>).map((p) => [p.user_id, p.username]));
    return pairs
      .filter((p) => names.get(p.other))
      .map((p) => ({ conversationId: p.id, userId: p.other, username: names.get(p.other) as string }));
  } catch {
    return [];
  }
}

export function inviteText(origin: string): string {
  return `Come hang out with me at Seven Oaks Social Club, our 3D club on Mitype. Walk in here: ${origin}/lobby`;
}

/** Sends an invite into an existing conversation. True when sent. */
export async function sendInvite(myId: string, conversationId: string, text: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('messages').insert({ conversation_id: conversationId, sender_id: accountOf(myId), content: text });
    return !error;
  } catch {
    return false;
  }
}

// --- blocking and reporting -------------------------------------------------------------

/** Blocks a member (the same list as Block on their profile). True when done. */
export async function blockMember(myId: string, personId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('blocked_users').insert({ user_id: accountOf(myId), blocked_user_id: accountOf(personId) });
    // already blocked counts as done
    return !error || error.code === '23505';
  } catch {
    return false;
  }
}

/** Reports a member with a reason (stored for review, and blocks them, as on profiles). */
export async function reportMember(myId: string, personId: string, reason: string): Promise<boolean> {
  const row = { user_id: accountOf(myId), blocked_user_id: accountOf(personId), reason: `[Seven Oaks] ${reason.trim().slice(0, 480)}` };
  try {
    const { error } = await supabase.from('blocked_users').upsert(row);
    if (!error) return true;
    if (error.code !== '23505') return false;
    // already blocked: add the reason to the existing row
    const { error: again } = await supabase.from('blocked_users')
      .update({ reason: row.reason })
      .eq('user_id', row.user_id)
      .eq('blocked_user_id', row.blocked_user_id);
    return !again;
  } catch {
    return false;
  }
}

/** The official Mitype account's id (the club host), or null if it cannot be found. */
export async function loadMitypeId(): Promise<string | null> {
  try {
    const { data } = await supabase.from('profiles').select('user_id').eq('username', 'mitype').maybeSingle();
    const id = (data as { user_id?: unknown } | null)?.user_id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
