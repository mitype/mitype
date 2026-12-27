// Joining, leaving and removing people from a group or room.
//
// The member list is one field, so it must be read fresh right before it is
// changed. Writing back a list that was loaded minutes ago threw out everyone
// who had joined since.

import { supabase } from './supabaseClient';

export interface MemberLists { participant_ids: string[]; moderator_ids: string[] }

/** Reads the newest lists, applies the change, saves. Throws when it fails. */
export async function changeMembers(convoId: string, change: (now: MemberLists) => Partial<MemberLists>): Promise<MemberLists> {
  const { data, error } = await supabase
    .from('conversations')
    .select('participant_ids, moderator_ids')
    .eq('id', convoId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('That conversation is no longer available.');
  const now: MemberLists = { participant_ids: data.participant_ids ?? [], moderator_ids: data.moderator_ids ?? [] };
  const patch = change(now);
  const { error: saveError } = await supabase
    .from('conversations')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', convoId);
  if (saveError) throw saveError;
  return { ...now, ...patch };
}

/** Takes me out of a group or room. Throws when it fails. */
export async function leaveConversation(convoId: string, me: string): Promise<void> {
  const { error } = await supabase.rpc('leave_conversation', { convo: convoId });
  if (!error) return;
  // Before supabase-december-fixes.sql has been run the function is not there yet.
  if (error.code !== 'PGRST202' && error.code !== '42883') throw error;
  await changeMembers(convoId, (now) => ({
    participant_ids: now.participant_ids.filter((id) => id !== me),
    moderator_ids: now.moderator_ids.filter((id) => id !== me),
  }));
}
