-- Pyinsara: inventory/payment hardening based on the supplied Supabase schema export.
-- Additive and rerunnable. Review on a staging project before production.
-- The migration updates only stock_qty for legacy paid/pending orders and the new
-- stock_deducted_at marker for legacy orders; it does not insert/delete orders or products.

BEGIN;

-- Track whether this order has had its stock deducted. This is the idempotency
-- marker used to avoid duplicate deductions/restores.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stock_deducted_at timestamptz;

-- Existing active orders in these states were deducted by the previous
-- status-based trigger. Mark them to prevent a second deduction after upgrade.
UPDATE public.orders
   SET stock_deducted_at = COALESCE(updated_at, created_at, now())
 WHERE stock_deducted_at IS NULL
   AND status::text IN ('confirmed', 'packing', 'shipped', 'delivered');

-- The old trigger did not deduct stock for orders that were already paid but
-- still pending. Deduct those now, atomically; abort the whole migration if
-- stock is no longer sufficient or an order line is invalid.
DO $backfill_paid_pending$
DECLARE
  v_order record;
  v_item record;
  v_updated integer;
BEGIN
  FOR v_order IN
    SELECT o.id
      FROM public.orders AS o
     WHERE o.payment_status::text = 'paid'
       AND o.status::text = 'pending'
       AND o.stock_deducted_at IS NULL
     ORDER BY o.id
     FOR UPDATE
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.order_items AS oi WHERE oi.order_id = v_order.id
    ) THEN
      RAISE EXCEPTION 'Cannot migrate paid order %: no order items', v_order.id;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.order_items AS oi
       WHERE oi.order_id = v_order.id
         AND (oi.product_id IS NULL OR oi.base_quantity IS NULL OR oi.base_quantity <= 0)
    ) THEN
      RAISE EXCEPTION 'Cannot migrate paid order %: invalid order item', v_order.id;
    END IF;

    FOR v_item IN
      SELECT oi.product_id, SUM(oi.base_quantity) AS quantity
        FROM public.order_items AS oi
       WHERE oi.order_id = v_order.id
       GROUP BY oi.product_id
       ORDER BY oi.product_id
    LOOP
      UPDATE public.products AS p
         SET stock_qty = p.stock_qty - v_item.quantity
       WHERE p.id = v_item.product_id
         AND p.stock_qty >= v_item.quantity;

      GET DIAGNOSTICS v_updated = ROW_COUNT;
      IF v_updated <> 1 THEN
        RAISE EXCEPTION 'Cannot migrate paid order %: insufficient stock for product %',
          v_order.id, v_item.product_id;
      END IF;
    END LOOP;

    UPDATE public.orders
       SET stock_deducted_at = now()
     WHERE id = v_order.id;
  END LOOP;
END;
$backfill_paid_pending$;

-- Internal helper: restore stock exactly once. Only trigger functions call it.
CREATE OR REPLACE FUNCTION public.restore_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_deducted_at timestamptz;
  v_item record;
BEGIN
  SELECT o.stock_deducted_at
    INTO v_deducted_at
    FROM public.orders AS o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND OR v_deducted_at IS NULL THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT oi.product_id, SUM(oi.base_quantity) AS quantity
      FROM public.order_items AS oi
     WHERE oi.order_id = p_order_id
       AND oi.product_id IS NOT NULL
     GROUP BY oi.product_id
     ORDER BY oi.product_id
  LOOP
    UPDATE public.products AS p
       SET stock_qty = p.stock_qty + v_item.quantity
     WHERE p.id = v_item.product_id;
  END LOOP;

  UPDATE public.orders
     SET stock_deducted_at = NULL
   WHERE id = p_order_id
     AND stock_deducted_at IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.restore_order_stock(uuid) FROM PUBLIC, anon, authenticated;

-- Stock is deducted only on the transition to payment_status='paid'.
-- Row-by-row ordered updates prevent overselling under concurrent checkouts.
CREATE OR REPLACE FUNCTION public.deduct_order_stock_after_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_item record;
  v_updated integer;
BEGIN
  IF NEW.payment_status::text = 'paid'
     AND OLD.payment_status::text IS DISTINCT FROM 'paid' THEN

    IF NEW.status::text = 'cancelled' THEN
      RAISE EXCEPTION 'Cancelled order cannot be marked paid';
    END IF;

    IF NEW.stock_deducted_at IS NOT NULL THEN
      RETURN NEW;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.order_items AS oi WHERE oi.order_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Order has no items';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.order_items AS oi
       WHERE oi.order_id = NEW.id
         AND (oi.product_id IS NULL OR oi.base_quantity IS NULL OR oi.base_quantity <= 0)
    ) THEN
      RAISE EXCEPTION 'Order contains an unavailable product or invalid base quantity';
    END IF;

    FOR v_item IN
      SELECT oi.product_id, SUM(oi.base_quantity) AS quantity
        FROM public.order_items AS oi
       WHERE oi.order_id = NEW.id
       GROUP BY oi.product_id
       ORDER BY oi.product_id
    LOOP
      UPDATE public.products AS p
         SET stock_qty = p.stock_qty - v_item.quantity
       WHERE p.id = v_item.product_id
         AND p.stock_qty >= v_item.quantity;

      GET DIAGNOSTICS v_updated = ROW_COUNT;
      IF v_updated <> 1 THEN
        RAISE EXCEPTION 'Insufficient stock for product %', v_item.product_id;
      END IF;
    END LOOP;

    UPDATE public.orders
       SET stock_deducted_at = now()
     WHERE id = NEW.id
       AND stock_deducted_at IS NULL;

  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS orders_stock_on_paid ON public.orders;
CREATE TRIGGER orders_stock_on_paid
AFTER UPDATE OF payment_status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.deduct_order_stock_after_payment();

-- Keep the existing order-state rules, but do not deduct stock on confirmation.
-- If a paid order is cancelled, restore its stock once. A refund alone does not
-- restock an order that is still active; the order must be cancelled.
CREATE OR REPLACE FUNCTION public.handle_order_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status::text = OLD.status::text THEN
    RETURN NEW;
  END IF;

  IF OLD.status::text = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled order cannot be reopened';
  END IF;

  IF NOT (
    (OLD.status::text = 'pending' AND NEW.status::text IN ('confirmed', 'cancelled'))
    OR (OLD.status::text = 'confirmed' AND NEW.status::text IN ('packing', 'cancelled'))
    OR (OLD.status::text = 'packing' AND NEW.status::text IN ('shipped', 'cancelled'))
    OR (OLD.status::text = 'shipped' AND NEW.status::text = 'delivered')
  ) THEN
    RAISE EXCEPTION 'Invalid order status transition';
  END IF;

  IF NEW.status::text = 'cancelled' THEN
    PERFORM public.restore_order_stock(NEW.id);
  END IF;

  RETURN NEW;
END;
$function$;

-- Recreate explicitly so this migration is safe if a trigger was removed manually.
DROP TRIGGER IF EXISTS order_stock_management ON public.orders;
CREATE TRIGGER order_stock_management
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.handle_order_stock();

-- The strict payment-proof upload policy already checks both the user's folder
-- and ownership of the order folder. Remove the duplicate permissive policy
-- that checked only the first folder segment.
DROP POLICY IF EXISTS "Customer upload own payment proof" ON storage.objects;

-- Fix admin creation: admin_users.role only accepts owner, manager, fulfillment.
-- The previous function attempted to insert the invalid role value 'admin'.
CREATE OR REPLACE FUNCTION public.admin_manage_user(p_user_id uuid, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_admin_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin permission required';
  END IF;

  IF p_user_id IS NULL OR p_action IS NULL OR p_action NOT IN ('add', 'remove') THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  PERFORM pg_advisory_xact_lock(918273645);

  IF p_action = 'add' THEN
    INSERT INTO public.admin_users (user_id, role)
    VALUES (p_user_id, 'manager')
    ON CONFLICT (user_id) DO NOTHING;

    RETURN jsonb_build_object('success', true, 'action', 'added');
  END IF;

  SELECT COUNT(*) INTO v_admin_count FROM public.admin_users;

  IF NOT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Admin not found';
  END IF;

  IF v_admin_count <= 1 THEN
    RAISE EXCEPTION 'Cannot remove the last admin';
  END IF;

  DELETE FROM public.admin_users WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', true, 'action', 'removed');
END;
$function$;

COMMIT;
