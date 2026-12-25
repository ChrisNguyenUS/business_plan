-- website_06: EB-3 job list for /services/immigration/eb3
-- (spec 2026-12-25-website-eb3-landing-redesign-design).
-- Public reads see published rows only; writes are admin-only. Additive: no
-- existing table is touched. No SECURITY DEFINER functions.

create table public.eb3_jobs (
  id uuid primary key default gen_random_uuid(),
  title_vi text not null check (char_length(btrim(title_vi)) between 1 and 120),
  title_en text not null check (char_length(btrim(title_en)) between 1 and 120),
  employer_name text not null check (char_length(btrim(employer_name)) between 1 and 120),
  city text check (city is null or char_length(city) <= 80),
  state text not null check (state ~ '^[A-Z]{2}$'),
  industry text not null check (industry in ('food', 'restaurant', 'hotel', 'manufacturing', 'warehouse', 'farm', 'care', 'other')),
  wage_hourly numeric(6,2) check (wage_hourly is null or (wage_hourly > 0 and wage_hourly < 200)),
  english text not null default 'none' check (english in ('none', 'basic', 'conversational')),
  housing text not null default 'none' check (housing in ('none', 'help', 'provided')),
  openings int check (openings is null or openings between 1 and 999),
  status text not null default 'open' check (status in ('open', 'soon', 'closed')),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  logo_url text check (logo_url is null or char_length(logo_url) <= 500),
  sort_order int not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.eb3_jobs_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.eb3_jobs_touch() from public, anon, authenticated;

create trigger eb3_jobs_touch
  before update on public.eb3_jobs
  for each row execute function public.eb3_jobs_touch();

alter table public.eb3_jobs enable row level security;

create policy eb3_jobs_select_anon on public.eb3_jobs
  for select to anon using (published);
create policy eb3_jobs_select_auth on public.eb3_jobs
  for select to authenticated using (published or (select public.is_admin()));
create policy eb3_jobs_insert_admin on public.eb3_jobs
  for insert to authenticated with check ((select public.is_admin()));
create policy eb3_jobs_update_admin on public.eb3_jobs
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy eb3_jobs_delete_admin on public.eb3_jobs
  for delete to authenticated using ((select public.is_admin()));

revoke all on public.eb3_jobs from anon, authenticated;
grant select on public.eb3_jobs to anon, authenticated;
grant insert, update, delete on public.eb3_jobs to authenticated;

-- Photos and logos. A public bucket serves files by URL without a policy; the
-- policies below only let an admin upload, list and remove.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eb3-jobs', 'eb3-jobs', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "eb3-jobs admin read" on storage.objects
  for select to authenticated using (bucket_id = 'eb3-jobs' and (select public.is_admin()));
create policy "eb3-jobs admin upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'eb3-jobs' and (select public.is_admin()));
create policy "eb3-jobs admin remove" on storage.objects
  for delete to authenticated using (bucket_id = 'eb3-jobs' and (select public.is_admin()));
