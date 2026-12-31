-- Fix "permission denied for function is_admin".
--
-- RLS policies such as "public read active products" call
-- public.is_admin() while serving anon/authenticated reads. If those
-- roles lack EXECUTE on the function, the whole query fails with
-- "permission denied for function is_admin" and no products load.
-- is_admin() only reports whether auth.uid() is an admin, so granting
-- EXECUTE to anon and authenticated is safe.
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
