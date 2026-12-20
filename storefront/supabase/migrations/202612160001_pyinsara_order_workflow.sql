-- Pyinsara order workflow: delivery confirmation and automatic 48-hour completion.
-- Run this migration in Supabase SQL Editor before deploying the updated app.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipped_at timestamptz;

CREATE OR REPLACE FUNCTION public.pyinsara_set_shipped_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'shipped' AND (OLD.status IS DISTINCT FROM 'shipped') THEN
    NEW.shipped_at := COALESCE(NEW.shipped_at, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pyinsara_orders_set_shipped_at ON public.orders;
CREATE TRIGGER pyinsara_orders_set_shipped_at
BEFORE UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.pyinsara_set_shipped_at();

CREATE OR REPLACE FUNCTION public.pyinsara_auto_deliver_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE changed_count integer;
BEGIN
  UPDATE public.orders
     SET status = 'delivered', updated_at = now()
   WHERE status = 'shipped'
     AND shipped_at IS NOT NULL
     AND shipped_at <= now() - interval '48 hours';
  GET DIAGNOSTICS changed_count = ROW_COUNT;
  RETURN changed_count;
END;
$$;

-- pg_cron is available on Supabase projects that have the extension enabled.
-- If extension creation is not permitted on your project, enable pg_cron from
-- Supabase Dashboard > Database > Extensions, then run the schedule block below.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid)
      FROM cron.job
     WHERE jobname = 'pyinsara-auto-deliver-orders';
    PERFORM cron.schedule(
      'pyinsara-auto-deliver-orders',
      '* * * * *',
      'SELECT public.pyinsara_auto_deliver_orders();'
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.pyinsara_customer_order_action(
  p_order_id uuid,
  p_action text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE current_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login required';
  END IF;

  SELECT status INTO current_status
    FROM public.orders
   WHERE id = p_order_id AND user_id = auth.uid()
   FOR UPDATE;

  IF current_status IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF p_action = 'cancel' AND current_status IN ('pending', 'confirmed', 'packing') THEN
    UPDATE public.orders SET status = 'cancelled', updated_at = now()
     WHERE id = p_order_id AND user_id = auth.uid();
    RETURN true;
  ELSIF p_action = 'delivered' AND current_status = 'shipped' THEN
    UPDATE public.orders SET status = 'delivered', updated_at = now()
     WHERE id = p_order_id AND user_id = auth.uid();
    RETURN true;
  END IF;

  RAISE EXCEPTION 'This action is not allowed for the current order status';
END;
$$;

REVOKE ALL ON FUNCTION public.pyinsara_customer_order_action(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pyinsara_customer_order_action(uuid, text) TO authenticated;
