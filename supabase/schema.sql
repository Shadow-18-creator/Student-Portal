-- Student Portal: Profiles & Tickets Schema for Supabase Postgres
-- Run in Supabase SQL Editor (Project: luuhecozsxrehzgqbaxn)

create table if not exists public.profiles (
  uid text primary key,
  college_email text not null,
  name text not null,
  branch text not null,
  year text not null,
  section text not null,
  roll_number text not null,
  phone_number text not null default '',
  google_email text default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.tickets (
  id text primary key,
  student_uid text references public.profiles(uid) on delete set null,
  student_name text not null,
  student_email text default '',
  student_phone text default '',
  student_profile jsonb,
  query_text text not null,
  summary text not null,
  category text not null,
  severity text not null,
  status text not null default 'Open',
  upvotes integer not null default 0,
  voted_by jsonb not null default '[]'::jsonb,
  remark text not null default '',
  attachment jsonb,
  rating integer,
  source text default 'Classifier',
  timeline jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_tickets_category on public.tickets (category);
create index if not exists idx_tickets_status on public.tickets (status);
create index if not exists idx_tickets_created_at on public.tickets (created_at desc);

alter table public.profiles enable row level security;
alter table public.tickets enable row level security;

-- Because authentication is handled by Firebase Auth (Microsoft Outlook OAuth)
-- on the client, grant anon/authenticated Data API access with policies.
-- For stricter security later, swap to Supabase Auth JWTs or a server API.
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to anon, authenticated;
grant select, insert, update on public.tickets to anon, authenticated;

drop policy if exists "Allow profile read" on public.profiles;
create policy "Allow profile read" on public.profiles
  for select to anon, authenticated using (true);

drop policy if exists "Allow profile upsert" on public.profiles;
create policy "Allow profile upsert" on public.profiles
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow profile update" on public.profiles;
create policy "Allow profile update" on public.profiles
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow ticket read" on public.tickets;
create policy "Allow ticket read" on public.tickets
  for select to anon, authenticated using (true);

drop policy if exists "Allow ticket insert" on public.tickets;
create policy "Allow ticket insert" on public.tickets
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow ticket update" on public.tickets;
create policy "Allow ticket update" on public.tickets
  for update to anon, authenticated using (true) with check (true);

-- Enable Realtime on tickets
alter publication supabase_realtime add table public.tickets;