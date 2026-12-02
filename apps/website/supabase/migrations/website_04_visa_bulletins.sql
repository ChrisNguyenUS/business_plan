-- website_04: Visa Bulletin tool (spec 2026-12-01-website-visa-bulletin-design §4.3).
-- One row per monthly Department of State bulletin + one row per cut-off cell.
-- Public reads see published bulletins only; writes are admin-only (admin import
-- page) or service role (backfill script, cron). No SECURITY DEFINER functions.

create table public.visa_bulletins (
  id uuid primary key default gen_random_uuid(),
  month date not null unique
    constraint visa_bulletins_month_first_day check (extract(day from month) = 1),
  source_url text,
  bulletin_date date,
  uscis_family_chart text
    check (uscis_family_chart in ('final_action', 'dates_for_filing')),
  uscis_employment_chart text
    check (uscis_employment_chart in ('final_action', 'dates_for_filing')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  raw_source text,
  admin_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index visa_bulletins_published_month_idx
  on public.visa_bulletins (month desc) where status = 'published';

create table public.visa_bulletin_cutoffs (
  bulletin_id uuid not null references public.visa_bulletins (id) on delete cascade,
  chart text not null check (chart in ('final_action', 'dates_for_filing')),
  category text not null check (category ~ '^[A-Z0-9_]+$'),
  country text not null check (country ~ '^[A-Z]{2,3}$'),
  kind text not null check (kind in ('date', 'current', 'unavailable')),
  cutoff_date date,
  constraint visa_bulletin_cutoffs_date_iff_kind
    check ((kind = 'date') = (cutoff_date is not null)),
  primary key (bulletin_id, chart, category, country)
);

-- history queries: one (chart, category, country) series across months
create index visa_bulletin_cutoffs_series_idx
  on public.visa_bulletin_cutoffs (chart, category, country);

-- updated_at on every write; published_at stamped once, on first publish.
create function public.visa_bulletins_touch()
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
revoke execute on function public.visa_bulletins_touch() from public, anon, authenticated;

create trigger visa_bulletins_touch
  before insert or update on public.visa_bulletins
  for each row execute function public.visa_bulletins_touch();

alter table public.visa_bulletins enable row level security;
alter table public.visa_bulletin_cutoffs enable row level security;

-- visa_bulletins: anon sees published; admins see drafts too.
create policy visa_bulletins_select_anon on public.visa_bulletins
  for select to anon using (status = 'published');
create policy visa_bulletins_select_auth on public.visa_bulletins
  for select to authenticated using (status = 'published' or (select public.is_admin()));
create policy visa_bulletins_insert_admin on public.visa_bulletins
  for insert to authenticated with check ((select public.is_admin()));
create policy visa_bulletins_update_admin on public.visa_bulletins
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy visa_bulletins_delete_admin on public.visa_bulletins
  for delete to authenticated using ((select public.is_admin()));

-- visa_bulletin_cutoffs: visible when the parent bulletin is published.
create policy visa_bulletin_cutoffs_select_anon on public.visa_bulletin_cutoffs
  for select to anon using (
    exists (select 1 from public.visa_bulletins b
            where b.id = bulletin_id and b.status = 'published'));
create policy visa_bulletin_cutoffs_select_auth on public.visa_bulletin_cutoffs
  for select to authenticated using (
    (select public.is_admin())
    or exists (select 1 from public.visa_bulletins b
               where b.id = bulletin_id and b.status = 'published'));
create policy visa_bulletin_cutoffs_insert_admin on public.visa_bulletin_cutoffs
  for insert to authenticated with check ((select public.is_admin()));
create policy visa_bulletin_cutoffs_update_admin on public.visa_bulletin_cutoffs
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy visa_bulletin_cutoffs_delete_admin on public.visa_bulletin_cutoffs
  for delete to authenticated using ((select public.is_admin()));

grant select on public.visa_bulletins, public.visa_bulletin_cutoffs to anon, authenticated;
grant insert, update, delete on public.visa_bulletins, public.visa_bulletin_cutoffs to authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.visa_bulletins, public.visa_bulletin_cutoffs from anon;
revoke truncate, references, trigger
  on public.visa_bulletins, public.visa_bulletin_cutoffs from authenticated;
