-- Lock down direct anon/authenticated writes: all mutations go through
-- Firebase-JWT-verified Vercel APIs (/api/profile, /api/tickets).

-- 1. Profiles: revoke direct anon reads & writes (fetched via /api/profile)
drop policy if exists "Allow profile read" on public.profiles;
drop policy if exists "Allow profile upsert" on public.profiles;
drop policy if exists "Allow profile update" on public.profiles;
revoke all on public.profiles from anon, authenticated;

-- 2. Tickets: drop legacy student_phone column, restrict SELECT to authenticated
-- users via RLS, and expose a sanitized public_tickets view without PII.
alter table public.tickets drop column if exists student_phone;

drop policy if exists "Allow ticket read" on public.tickets;
drop policy if exists "Allow ticket insert" on public.tickets;
drop policy if exists "Allow ticket update" on public.tickets;
drop policy if exists "Authenticated read tickets" on public.tickets;

revoke all on public.tickets from anon;
revoke insert, update, delete on public.tickets from authenticated;
grant select on public.tickets to authenticated;

create policy "Authenticated read tickets"
  on public.tickets for select
  to authenticated
  using (auth.role() = 'authenticated');

create or replace view public.public_tickets as
select
  id,
  query_text,
  summary,
  category,
  severity,
  status,
  upvotes,
  remark,
  attachment,
  rating,
  source,
  timeline,
  escalated_at,
  created_at
from public.tickets;

grant select on public.public_tickets to anon, authenticated;

-- 3. Private contacts: no direct anon access at all
drop policy if exists "Allow insert private contact" on public.ticket_private_contacts;
revoke all on public.ticket_private_contacts from anon, authenticated;

-- 4. Ensure service_role retains full server-side privileges
grant select, insert, update, delete on public.profiles, public.tickets, public.ticket_private_contacts to service_role;
grant select on public.public_tickets to service_role;