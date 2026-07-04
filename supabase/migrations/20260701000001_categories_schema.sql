-- 20260701000001_categories_schema.sql
-- Ensure the `categories` table and its `type` column exist.
-- Fully idempotent and non-destructive: safe to run against the existing DB.

-- gen_random_uuid() lives in pgcrypto (already enabled on Supabase, but be safe).
create extension if not exists pgcrypto;

-- Safety net: create the table only if it doesn't already exist.
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null,
  type       text not null default 'expense',
  created_at timestamptz not null default now()
);

-- If the table pre-existed without a `type` column, add it.
-- NOTE: `type` is intentionally left as free text (no CHECK constraint) because
-- the app also uses the value 'other' in addition to 'expense'/'income'.
alter table public.categories
  add column if not exists type text not null default 'expense';

-- The seed trigger inserts rows without an explicit created_at, so guarantee a default.
alter table public.categories
  alter column created_at set default now();

-- Row Level Security: each user only sees and manages their own categories.
-- (Re-asserting the standard ownership policies here is idempotent.)
alter table public.categories enable row level security;

drop policy if exists "categories_select_own" on public.categories;
create policy "categories_select_own"
  on public.categories for select
  using (auth.uid() = user_id);

drop policy if exists "categories_insert_own" on public.categories;
create policy "categories_insert_own"
  on public.categories for insert
  with check (auth.uid() = user_id);

drop policy if exists "categories_update_own" on public.categories;
create policy "categories_update_own"
  on public.categories for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "categories_delete_own" on public.categories;
create policy "categories_delete_own"
  on public.categories for delete
  using (auth.uid() = user_id);
