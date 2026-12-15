-- 037_crm_sales_role.sql
--
-- Manna CRM, phase 0. Spec: docs/superpowers/specs/2026-12-14-eb3-sales-crm-design.md §6
--
-- New role 'sales': signs in to crm.mannaos.com only. It gets NOTHING from the
-- existing tables, because every old policy goes through the staff-or-admin helper, which
-- is an allowlist of ('admin','staff'). internal_app's proxy was switched to
-- an admin/staff allowlist first (commit "let only admin and staff past the
-- proxy"); this migration must not be applied before that deploy.
--
-- is_crm_user() mirrors that helper (n400_29) and its grant posture.

BEGIN;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'staff', 'client', 'sales'));

CREATE OR REPLACE FUNCTION public.is_crm_user()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'sales')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_crm_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_crm_user() TO authenticated;

COMMIT;
