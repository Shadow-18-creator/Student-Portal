-- Lock down direct anon/authenticated writes: all mutations go through
-- Firebase-JWT-verified Vercel APIs (/api/profile, /api/tickets).

-- 1. Profiles: revoke direct anon reads & writes (fetched via /api/profile)
drop policy if exists "Allow profile read" on public.profiles;
drop policy if exists "Allow profile upsert" on public.profiles;
drop policy if exists "Allow profile update" on public.profiles;
revoke all on public.profiles from anon, authenticated;

-- 2. Tickets: keep SELECT for Realtime feed, revoke direct INSERT/UPDATE
drop policy if exists "Allow ticket insert" on public.tickets;
drop policy if exists "Allow ticket update" on public.tickets;
revoke insert, update, delete on public.tickets from anon, authenticated;
grant select on public.tickets to anon, authenticated;

-- 3. Private contacts: no direct anon access at all
drop policy if exists "Allow insert private contact" on public.ticket_private_contacts;
revoke all on public.ticket_private_contacts from anon, authenticated;