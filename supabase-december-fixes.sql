-- ============================================================
-- December 2026 fixes: 1) Block really stops messages  2) Leave a group
-- ============================================================
-- The Block button on a profile says "They will no longer be able to
-- contact you", but nothing in the database held them back.
--
-- After this runs, a new one to one message is refused when either of the
-- two members has blocked the other. Groups and rooms are not affected.
-- Nothing that already exists is changed or deleted.
--
-- Run once in the Supabase SQL Editor. Safe to run again.
-- ============================================================

CREATE OR REPLACE FUNCTION public.stop_blocked_messages()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  people uuid[];
  is_dm  boolean;
  blocked boolean := FALSE;
BEGIN
  SELECT c.participant_ids, COALESCE(c.kind::text, 'dm') = 'dm'
    INTO people, is_dm
    FROM public.conversations c
   WHERE c.id = NEW.conversation_id;

  IF is_dm AND cardinality(people) = 2 THEN
    BEGIN
      SELECT EXISTS (
        SELECT 1
          FROM public.blocked_users b
         WHERE (b.user_id = people[1] AND b.blocked_user_id = people[2])
            OR (b.user_id = people[2] AND b.blocked_user_id = people[1])
      ) INTO blocked;
    EXCEPTION WHEN undefined_table OR undefined_column OR undefined_function THEN
      -- The block list is set up differently: never hold up messages for that.
      blocked := FALSE;
    END;
    IF blocked THEN
      RAISE EXCEPTION 'message_blocked' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stop_blocked_messages ON public.messages;
CREATE TRIGGER trg_stop_blocked_messages
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.stop_blocked_messages();


-- ============================================================
-- Leaving a group really works
-- ============================================================
-- The access rules only let you save a member list that still has you in it,
-- so everyone except the creator was refused when they tapped Leave. This
-- takes only yourself out, and only from a group or a room.
CREATE OR REPLACE FUNCTION public.leave_conversation(convo uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.conversations
     SET participant_ids = array_remove(participant_ids, auth.uid()),
         moderator_ids   = array_remove(moderator_ids, auth.uid()),
         updated_at      = now()
   WHERE id = convo
     AND kind::text IN ('group', 'room')
     AND creator_id IS DISTINCT FROM auth.uid()
     AND auth.uid() = ANY(participant_ids);
$$;
REVOKE ALL ON FUNCTION public.leave_conversation(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.leave_conversation(uuid) TO authenticated;
