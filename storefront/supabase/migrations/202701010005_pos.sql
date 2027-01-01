-- Pyinsara POS improvements (idempotent).
-- Run in Supabase SQL Editor. Frontend degrades gracefully before this runs:
-- barcode select falls back, extra order columns update is ignored on error,
-- returns insert shows a Burmese error until py_pos_returns exists.

-- 1) Product barcode
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode text;
CREATE INDEX IF NOT EXISTS products_barcode_idx ON public.products (barcode);

-- 2) POS sale detail columns on orders (discount/tendered/change/reference/credit)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'orders') THEN
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS discount_mmk numeric(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS tendered_mmk numeric(12,2);
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS change_mmk numeric(12,2);
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_reference text;
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS credit_due_mmk numeric(12,2) NOT NULL DEFAULT 0;
  END IF;
END $$;

-- 3) Returns / refunds log
CREATE TABLE IF NOT EXISTS public.py_pos_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  amount_mmk numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_mmk >= 0),
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.py_pos_returns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin manage pos returns" ON public.py_pos_returns;
CREATE POLICY "admin manage pos returns" ON public.py_pos_returns
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.py_pos_returns TO authenticated;
