-- 20260701000003_seed_default_categories.sql
-- Seed a standard set of default categories for every NEW user, once, at signup.
--
-- Mechanism: an AFTER INSERT trigger on auth.users. Because the row in auth.users
-- is created at signup (before email confirmation), the categories are ready by the
-- time the user first logs in. The trigger fires ONLY on account creation, never on
-- login, so a category the user later deletes is not recreated.
--
-- SECURITY DEFINER: the function runs as its owner (postgres, which bypasses RLS),
-- so it can insert rows for the brand-new user_id. search_path is pinned for safety.

create or replace function public.seed_default_categories()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.categories (user_id, name, type)
  values
    (new.id, 'Entertainment', 'expense'),
    (new.id, 'Groceries',     'expense'),
    (new.id, 'Health',        'expense'),
    (new.id, 'Mortgage',      'expense'),
    (new.id, 'Other',         'expense'),
    (new.id, 'Subscriptions', 'expense'),
    (new.id, 'Transport',     'expense'),
    (new.id, 'Utilities',     'expense'),
    (new.id, 'Freelance',     'income'),
    (new.id, 'Investments',   'income'),
    (new.id, 'Other Income',  'income'),
    (new.id, 'Salary',        'income')
  -- Idempotent: if the seed ever runs twice for a user, do nothing.
  on conflict (user_id, name, type) do nothing;

  return new;
end;
$$;

-- (Re)attach the trigger. Drop-if-exists keeps this migration re-runnable.
drop trigger if exists on_auth_user_created_seed_categories on auth.users;
create trigger on_auth_user_created_seed_categories
  after insert on auth.users
  for each row
  execute function public.seed_default_categories();
