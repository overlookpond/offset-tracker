-- 20260701000002_categories_unique_constraint.sql
-- Enforce one category per (user_id, name, type). This is what makes the seed
-- insert idempotent via ON CONFLICT DO NOTHING.

-- A unique constraint cannot be added while duplicates exist, so first collapse
-- any exact duplicate rows, keeping the physically-oldest row in each group.
-- (ctid comparison is a safe way to pick a single survivor per group.)
delete from public.categories a
using public.categories b
where a.user_id = b.user_id
  and a.name    = b.name
  and a.type    = b.type
  and a.ctid    > b.ctid;

-- Add the constraint only if it isn't already present.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'categories_user_name_type_key'
      and conrelid = 'public.categories'::regclass
  ) then
    alter table public.categories
      add constraint categories_user_name_type_key
      unique (user_id, name, type);
  end if;
end $$;
