-- Offline SMS Intake Inbox for Department Admins
-- Run in Supabase SQL Editor after schema.sql

create table if not exists public.sms_offline_inbox (
  id text primary key,
  department text not null,
  recipient_phone text not null default '',
  sender_phone text not null,
  raw_sms text not null,
  query_text text not null,
  offline_category text not null default '',
  offline_severity text not null default 'Medium',
  matched_uid text references public.profiles(uid) on delete set null,
  matched_student_name text not null default '',
  matched_student_email text not null default '',
  status text not null default 'Pending' check (status in ('Pending', 'Promoted', 'Dismissed')),
  promoted_ticket_id text references public.tickets(id) on delete set null,
  received_at timestamptz not null default now()
);

alter table public.sms_offline_inbox enable row level security;
revoke all on public.sms_offline_inbox from anon, authenticated;
grant select, insert, update, delete on public.sms_offline_inbox to service_role;
