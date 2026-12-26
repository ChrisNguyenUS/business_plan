-- website_07: program fees, wage range, several states and a short description on
-- eb3_jobs; "not confirmed" values so the page never claims what nobody checked;
-- stage times the admin can edit. Additive: RLS and grants of eb3_jobs stay.

alter table public.eb3_jobs
  add column more_states text[] not null default '{}'
    check (array_length(more_states, 1) is null or (array_length(more_states, 1) <= 10 and array_to_string(more_states, ',', '?') ~ '^[A-Z]{2}(,[A-Z]{2})*$')),
  add column wage_max numeric(6,2) check (wage_max is null or (wage_max > 0 and wage_max < 200)),
  add column program_fee int check (program_fee is null or program_fee between 1 and 200000),
  add column fee_covers text not null default 'principal' check (fee_covers in ('principal', 'family')),
  -- null = not stated, 0 = no extra fee for dependents
  add column dependent_fee int check (dependent_fee is null or dependent_fee between 0 and 100000),
  add column summary_vi text check (summary_vi is null or char_length(summary_vi) <= 600),
  add column summary_en text check (summary_en is null or char_length(summary_en) <= 600),
  add constraint eb3_jobs_wage_range check (wage_max is null or (wage_hourly is not null and wage_max >= wage_hourly));

alter table public.eb3_jobs
  drop constraint eb3_jobs_status_check,
  drop constraint eb3_jobs_english_check,
  drop constraint eb3_jobs_housing_check,
  add constraint eb3_jobs_status_check check (status in ('listed', 'open', 'soon', 'closed')),
  add constraint eb3_jobs_english_check check (english in ('unknown', 'none', 'basic', 'conversational')),
  add constraint eb3_jobs_housing_check check (housing in ('unknown', 'none', 'help', 'provided')),
  alter column status set default 'listed',
  alter column english set default 'unknown',
  alter column housing set default 'unknown';

-- One row. PWD, PERM and the visa queue come from the DOL and Visa Bulletin
-- tables; only the stages without a feed are typed in here. Months.
create table public.eb3_stage_times (
  id boolean primary key default true check (id),
  prep_min int not null check (prep_min between 0 and 120),
  prep_max int not null check (prep_max between prep_min and 120),
  i140_min int not null check (i140_min between 0 and 120),
  i140_max int not null check (i140_max between i140_min and 120),
  nvc_min int not null check (nvc_min between 0 and 120),
  nvc_max int not null check (nvc_max between nvc_min and 120),
  as_of date not null
);

alter table public.eb3_stage_times enable row level security;
create policy eb3_stage_times_select on public.eb3_stage_times
  for select to anon, authenticated using (true);
create policy eb3_stage_times_update_admin on public.eb3_stage_times
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.eb3_stage_times from anon, authenticated;
grant select on public.eb3_stage_times to anon, authenticated;
grant update on public.eb3_stage_times to authenticated;

insert into public.eb3_stage_times (prep_min, prep_max, i140_min, i140_max, nvc_min, nvc_max, as_of)
values (1, 3, 9, 9, 3, 6, '2026-12-25');
