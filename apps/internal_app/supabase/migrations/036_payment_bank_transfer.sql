-- 036_payment_bank_transfer.sql
--
-- New payment method bank_transfer ("Bank transfer"). Widens the method list;
-- no row changes.

BEGIN;

ALTER TABLE public.payments DROP CONSTRAINT payments_method_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_method_check CHECK (method IN ('cash', 'check', 'card', 'zelle', 'bank_transfer'));

COMMIT;
