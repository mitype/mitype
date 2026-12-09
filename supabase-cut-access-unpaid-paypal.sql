-- ============================================================
-- Comp the owner account, then cut access for unpaid PayPal subscribers
-- ============================================================
-- Source: PayPal > Manage subscriptions > Unpaid (6), all PAUSED.
-- The app grants access only when subscriptions.status is 'active' or
-- 'trialing' (app/lib/access.ts). Setting the five unpaid rows to
-- 'suspended' sends them to /subscription on their next page load. Their
-- accounts and data are kept.
--
-- The owner account (ledrue_williams@yahoo.com) is comped instead, so it
-- keeps full access and PayPal events never change it. Comped members are
-- skipped by the suspend step.
--
-- When a suspended member fixes payment in PayPal, the webhook sets them
-- back to 'active' automatically.
--
-- Run in order: STEP 1 (review), STEP 2 (comp owner), STEP 3 (suspend),
-- STEP 4 (confirm).
-- ============================================================

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS is_comped BOOLEAN NOT NULL DEFAULT FALSE;

-- ---------- STEP 1: who matches, and their status right now -------------
select
  u.email,
  s.paypal_subscription_id,
  s.status,
  s.is_comped,
  s.current_period_end
from public.subscriptions s
join auth.users u on u.id = s.user_id
where s.paypal_subscription_id in (
    'I-0PY48R7EM4HD','I-XDTFNNCVX7VL','I-V9D75YXE2FS9',
    'I-B6G1M82F0PV4','I-LVET12Y3NDBR','I-HTLEAL4TSDMS'
  )
  or lower(u.email) in (
    'asial.williams20@gmail.com','meshahubbard@yahoo.com',
    'ledrue_williams@yahoo.com','legendaryvibez101@gmail.com',
    'david.quinzin@gmail.com','tristonwallas@yahoo.com'
  )
order by u.email;

-- ---------- STEP 2: comp the owner account (full access, no expiry) -----
update public.subscriptions s
set status = 'active',
    is_comped = true,
    current_period_end = '2099-12-31',
    trial_end = null,
    updated_at = now()
from auth.users u
where u.id = s.user_id
  and lower(u.email) = 'ledrue_williams@yahoo.com';

-- ---------- STEP 3: cut access for the five unpaid members --------------
-- Skips comped members, so the owner account stays active.
update public.subscriptions s
set status = 'suspended'
from auth.users u
where u.id = s.user_id
  and s.is_comped = false
  and (
    s.paypal_subscription_id in (
      'I-0PY48R7EM4HD','I-XDTFNNCVX7VL',
      'I-B6G1M82F0PV4','I-LVET12Y3NDBR','I-HTLEAL4TSDMS'
    )
    or lower(u.email) in (
      'asial.williams20@gmail.com','meshahubbard@yahoo.com',
      'legendaryvibez101@gmail.com','david.quinzin@gmail.com',
      'tristonwallas@yahoo.com'
    )
  );

-- ---------- STEP 4: confirm ---------------------------------------------
-- Expect: owner = active + comped. The other five = suspended.
select u.email, s.status, s.is_comped
from public.subscriptions s
join auth.users u on u.id = s.user_id
where lower(u.email) in (
  'asial.williams20@gmail.com','meshahubbard@yahoo.com',
  'ledrue_williams@yahoo.com','legendaryvibez101@gmail.com',
  'david.quinzin@gmail.com','tristonwallas@yahoo.com'
)
order by u.email;

-- ---------- EXTRA CHECK: anyone else with access but a lapsed period ----
-- Active/trialing, non-comped members whose paid period ended more than
-- 3 days ago. These may be missed webhooks. Compare with PayPal before
-- changing anything.
select
  u.email,
  s.status,
  s.paypal_subscription_id,
  s.current_period_end
from public.subscriptions s
join auth.users u on u.id = s.user_id
where s.status in ('active','trialing')
  and s.is_comped = false
  and s.current_period_end is not null
  and s.current_period_end < now() - interval '3 days'
order by s.current_period_end;
