// One place that finds or starts a one to one conversation.
//
// Looking up "a conversation that contains both of us" also matches groups and
// rooms, and asking the database for a single row fails as soon as two match.
// That used to open the wrong chat or start a second one with the same person.

import { supabase } from './supabaseClient';
import { isDirect, pickDm, type DmRow } from './dmPick';

export { isDirect, pickDm };
export type { DmRow };

/** The one to one conversation between two members, or null. Throws if the lookup itself failed. */
export async function findDm(me: string, them: string): Promise<DmRow | null> {
  // A pair of members can share many groups, so read them all and choose.
  const { data, error } = await supabase
    .from('conversations')
    .select('id, participant_ids, kind, status, created_at, hidden_for_user_ids')
    .contains('participant_ids', [me, them])
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;
  return pickDm((data ?? []) as DmRow[], me, them);
}

export interface EnsuredDm {
  /** The conversation to write in, or null when it could not be opened. */
  id: string | null;
  /** True when this call started it (a new request the other member approves). */
  created: boolean;
}

/** Finds the one to one conversation, or starts one as a request. Never throws. */
export async function ensureDm(me: string, them: string): Promise<EnsuredDm> {
  if (!me || !them || me === them) return { id: null, created: false };
  try {
    const existing = await findDm(me, them);
    if (existing) {
      // I deleted this chat from my inbox earlier. Writing to them again
      // brings it back, otherwise Message would lead to an empty inbox.
      const hidden = existing.hidden_for_user_ids ?? [];
      if (hidden.includes(me)) {
        await supabase
          .from('conversations')
          .update({ hidden_for_user_ids: hidden.filter((id) => id !== me) })
          .eq('id', existing.id);
      }
      return { id: existing.id, created: false };
    }
    const { data, error } = await supabase
      .from('conversations')
      .insert({ participant_ids: [me, them], initiated_by: me, status: 'pending' })
      .select('id')
      .single();
    if (error || !data) {
      console.warn('[dm] could not start the conversation:', error?.message);
      return { id: null, created: false };
    }
    return { id: data.id as string, created: true };
  } catch (e) {
    console.warn('[dm] lookup failed:', e);
    return { id: null, created: false };
  }
}

/** Remembers a yes or a no for a member. A second answer replaces the first. True when saved. */
export async function saveSwipe(me: string, them: string, direction: 'right' | 'left'): Promise<boolean> {
  const row = { user_id: me, target_user_id: them, direction };
  try {
    const { error } = await supabase.from('matches').upsert(row, { onConflict: 'user_id,target_user_id' });
    if (!error) return true;
    // 42P10: the table has no such unique rule, so a plain insert is right.
    if (error.code === '42P10') {
      const { error: plain } = await supabase.from('matches').insert(row);
      if (!plain || plain.code === '23505') return true;
    }
    console.warn('[dm] swipe not saved:', error.message);
    return false;
  } catch (e) {
    console.warn('[dm] swipe not saved:', e);
    return false;
  }
}
