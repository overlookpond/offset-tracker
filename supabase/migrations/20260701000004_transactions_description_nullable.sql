-- 20260701000004_transactions_description_nullable.sql
-- The app treats a transaction's description as optional, but the column was
-- created NOT NULL — so saving a transaction with a blank description failed
-- with a 400. Drop the constraint so description can be null (or empty).
-- Idempotent: running this when the column is already nullable is a no-op.

alter table public.transactions
  alter column description drop not null;
