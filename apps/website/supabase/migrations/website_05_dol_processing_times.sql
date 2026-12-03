-- website_05: DOL processing times (spec 2026-12-02-website-dol-processing-times-design §4.2).
-- One row per monthly DOL update of flag.dol.gov/processingtimes (PWD + PERM parts),
-- pasted by an admin. Public reads see published rows only; writes are admin-only.
-- No SECURITY DEFINER functions.

create table public.dol_processing_snapshots (
  id uuid primary key default gen_random_uuid(),
  pwd_as_of date not null,
  perm_as_of date not null unique,
  perm_days_30 int not null check (perm_days_30 > 0),
  perm_days_90 int not null check (perm_days_90 > 0),
  perm_days_180 int not null check (perm_days_180 > 0),
  pwd_queues jsonb not null check (jsonb_typeof(pwd_queues) = 'array'),
  pwd_reviews jsonb not null check (jsonb_typeof(pwd_reviews) = 'object'),
  pwd_backlog jsonb not null check (jsonb_typeof(pwd_backlog) = 'object'),
  raw_source text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index dol_processing_snapshots_published_idx
  on public.dol_processing_snapshots (perm_as_of desc) where status = 'published';

create function public.dol_processing_snapshots_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.dol_processing_snapshots_touch() from public, anon, authenticated;

create trigger dol_processing_snapshots_touch
  before insert or update on public.dol_processing_snapshots
  for each row execute function public.dol_processing_snapshots_touch();

alter table public.dol_processing_snapshots enable row level security;

create policy dol_snapshots_select_anon on public.dol_processing_snapshots
  for select to anon using (status = 'published');
create policy dol_snapshots_select_auth on public.dol_processing_snapshots
  for select to authenticated using (status = 'published' or (select public.is_admin()));
create policy dol_snapshots_insert_admin on public.dol_processing_snapshots
  for insert to authenticated with check ((select public.is_admin()));
create policy dol_snapshots_update_admin on public.dol_processing_snapshots
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy dol_snapshots_delete_admin on public.dol_processing_snapshots
  for delete to authenticated using ((select public.is_admin()));

grant select on public.dol_processing_snapshots to anon, authenticated;
grant insert, update, delete on public.dol_processing_snapshots to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.dol_processing_snapshots from anon;
revoke truncate, references, trigger on public.dol_processing_snapshots from authenticated;
