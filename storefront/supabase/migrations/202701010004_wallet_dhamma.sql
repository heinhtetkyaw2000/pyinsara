-- Wallet improvements (dhamma needs no new schema).
-- Run this in the Supabase SQL Editor. Safe to re-run (idempotent).
--
-- Evidenced table shapes (from app code; these tables live only in the
-- live Supabase project, not in this repo):
--   wallet_accounts     (user_id, balance_mmk)
--   wallet_requests     (id, user_id, request_type, amount_mmk,
--                        payment_method, reference_number, proof_path,
--                        status, admin_note, created_at, reviewed_at)
--   wallet_transactions (id, user_id, transaction_type, amount_mmk,
--                        balance_after_mmk, description, created_at)
--   profiles            (id, full_name, phone, username, customer_code, ...)
-- Money safety: balances are only changed inside these SECURITY DEFINER
-- RPCs (and the existing review_wallet_request / place_order_v3), never
-- by client-side updates. The frontend tolerates this SQL not having
-- been run yet (tolerant insert retry / Burmese "not ready" message).

-- 1) Withdraw payout destination -------------------------------------------
ALTER TABLE public.wallet_requests
  ADD COLUMN IF NOT EXISTS payout_account_name text;
ALTER TABLE public.wallet_requests
  ADD COLUMN IF NOT EXISTS payout_account_number text;

-- 2) Wallet-to-wallet transfer ---------------------------------------------
-- Debits auth.uid(), credits p_to_user, writes a wallet_transactions row
-- on both sides ('transfer_out' / 'transfer_in', positive amount_mmk,
-- balance_after_mmk = each side's new balance).
-- If the recipient has no wallet_accounts row yet, one is created with
-- (user_id, balance_mmk) only -- the two evidenced columns. If the live
-- table has other NOT NULL columns without defaults, that INSERT raises
-- and the whole transfer aborts with no money moved.
CREATE OR REPLACE FUNCTION public.py_wallet_transfer(
  p_to_user uuid,
  p_amount int,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender uuid := auth.uid();
  v_sender_balance bigint;
  v_recipient_balance bigint;
  v_description text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_sender IS NULL THEN
    RAISE EXCEPTION 'အကောင့်ဝင်ရန် လိုအပ်ပါသည်။';
  END IF;
  IF p_to_user IS NULL THEN
    RAISE EXCEPTION 'ငွေလက်ခံမည့်သူကို ရွေးချယ်ပါ။';
  END IF;
  IF p_to_user = v_sender THEN
    RAISE EXCEPTION 'မိမိအကောင့်သို့ ငွေလွှဲ၍ မရပါ။';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။';
  END IF;

  -- Lock the sender row first; balance check and debit are atomic.
  SELECT balance_mmk INTO v_sender_balance
    FROM public.wallet_accounts
   WHERE user_id = v_sender
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet အကောင့် မတွေ့ပါ။ Admin ထံ ဆက်သွယ်ပါ။';
  END IF;
  IF v_sender_balance < p_amount THEN
    RAISE EXCEPTION 'Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။';
  END IF;

  -- Recipient must be a real customer. Locking the profile row also
  -- serializes first-time wallet-account creation for this recipient.
  PERFORM 1 FROM public.profiles WHERE id = p_to_user FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ငွေလက်ခံမည့်သူကို မတွေ့ပါ။';
  END IF;

  SELECT balance_mmk INTO v_recipient_balance
    FROM public.wallet_accounts
   WHERE user_id = p_to_user
   FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.wallet_accounts (user_id, balance_mmk)
    VALUES (p_to_user, 0);
    v_recipient_balance := 0;
  END IF;

  UPDATE public.wallet_accounts
     SET balance_mmk = balance_mmk - p_amount
   WHERE user_id = v_sender
   RETURNING balance_mmk INTO v_sender_balance;

  UPDATE public.wallet_accounts
     SET balance_mmk = balance_mmk + p_amount
   WHERE user_id = p_to_user
   RETURNING balance_mmk INTO v_recipient_balance;

  INSERT INTO public.wallet_transactions
    (user_id, transaction_type, amount_mmk, balance_after_mmk, description)
  VALUES
    (v_sender, 'transfer_out', p_amount, v_sender_balance,
     COALESCE(v_description, 'Wallet မှ ငွေလွှဲထုတ်သည်')),
    (p_to_user, 'transfer_in', p_amount, v_recipient_balance,
     COALESCE(v_description, 'Wallet မှ ငွေလွှဲလက်ခံသည်'));

  RETURN jsonb_build_object(
    'success', true,
    'balance_mmk', v_sender_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.py_wallet_transfer(uuid, int, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_wallet_transfer(uuid, int, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.py_wallet_transfer(uuid, int, text) TO authenticated;

-- 3) Admin balance adjustment ----------------------------------------------
-- p_amount is signed: positive adds, negative deducts. The resulting
-- balance may never go negative. Writes one 'adjustment' transaction
-- with the signed amount_mmk and the reason as its description.
CREATE OR REPLACE FUNCTION public.py_wallet_adjust(
  p_user uuid,
  p_amount int,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance bigint;
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'စီမံခန့်ခွဲသူသာ လုပ်ဆောင်နိုင်ပါသည်။';
  END IF;
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'ဖောက်သည်ကို ရွေးချယ်ပါ။';
  END IF;
  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။';
  END IF;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'အကြောင်းရင်းကို ထည့်ပါ။';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ဖောက်သည်ကို မတွေ့ပါ။';
  END IF;

  SELECT balance_mmk INTO v_balance
    FROM public.wallet_accounts
   WHERE user_id = p_user
   FOR UPDATE;
  IF NOT FOUND THEN
    IF p_amount < 0 THEN
      RAISE EXCEPTION 'Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။';
    END IF;
    INSERT INTO public.wallet_accounts (user_id, balance_mmk)
    VALUES (p_user, 0);
    v_balance := 0;
  END IF;

  IF v_balance + p_amount < 0 THEN
    RAISE EXCEPTION 'Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။';
  END IF;

  UPDATE public.wallet_accounts
     SET balance_mmk = balance_mmk + p_amount
   WHERE user_id = p_user
   RETURNING balance_mmk INTO v_balance;

  INSERT INTO public.wallet_transactions
    (user_id, transaction_type, amount_mmk, balance_after_mmk, description)
  VALUES
    (p_user, 'adjustment', p_amount, v_balance, v_reason);

  RETURN jsonb_build_object(
    'success', true,
    'balance_mmk', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.py_wallet_adjust(uuid, int, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_wallet_adjust(uuid, int, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.py_wallet_adjust(uuid, int, text) TO authenticated;

-- 4) Dhamma book covers (media cover_path already exists) -------------------
ALTER TABLE public.community_books
  ADD COLUMN IF NOT EXISTS cover_path text;
