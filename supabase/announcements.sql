-- Dean Announcements Channel
-- Students can read; only Dean (via /api/announcements + DEAN passcode) can post/delete.

create table if not exists public.announcements (
  id text primary key,
  title text not null check (char_length(title) between 1 and 140),
  message text not null check (char_length(message) between 1 and 2000),
  priority text not null default 'General' check (priority in ('General', 'Urgent')),
  posted_by text not null default 'Dean Office',
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to authenticated;
grant select, insert, update, delete on public.announcements to service_role;

drop policy if exists "Authenticated read announcements" on public.announcements;
create policy "Authenticated read announcements"
  on public.announcements for select
  to authenticated
  using (auth.role() = 'authenticated');
