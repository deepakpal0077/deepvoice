-- Deepvoice — Supabase database schema for cloud mode.
-- Run this ONCE in Supabase Dashboard → SQL Editor → New query → Paste → Run.
-- It creates the private per-visitor workspace table and locks every row to its owner.

create table if not exists public.workspaces (
  id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;

-- Each visitor gets a private anonymous account; auth.uid() is that account's id.
drop policy if exists "workspaces_select_own" on public.workspaces;
create policy "workspaces_select_own" on public.workspaces
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists "workspaces_insert_own" on public.workspaces;
create policy "workspaces_insert_own" on public.workspaces
  for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "workspaces_update_own" on public.workspaces;
create policy "workspaces_update_own" on public.workspaces
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "workspaces_delete_own" on public.workspaces;
create policy "workspaces_delete_own" on public.workspaces
  for delete to authenticated
  using (auth.uid() = id);

grant usage on schema public to authenticated;
revoke all on public.workspaces from anon;
grant select, insert, update, delete on public.workspaces to authenticated;

-- Keep updated_at fresh on every save.
create or replace function public.touch_workspaces_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists workspaces_touch_updated_at on public.workspaces;
create trigger workspaces_touch_updated_at
  before update on public.workspaces
  for each row execute function public.touch_workspaces_updated_at();

-- Quick verification helper (optional): shows the table and its policies.
-- select tablename, policyname, cmd from pg_policies where tablename = 'workspaces';
