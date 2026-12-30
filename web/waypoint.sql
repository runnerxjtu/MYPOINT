begin;
create table public.waypoint_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null,
  payload jsonb not null,
  origin text not null,
  primary key (user_id, record_id),
  check (payload ? 'id' and jsonb_typeof(payload->'id') = 'string' and payload->>'id' = record_id)
);
alter table public.waypoint_records enable row level security;
revoke all on public.waypoint_records from public, anon, authenticated;
grant select, insert on public.waypoint_records to authenticated;
create policy waypoint_read on public.waypoint_records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy waypoint_add on public.waypoint_records for insert to authenticated
  with check ((select auth.uid()) = user_id);
commit;
