-- 1. Private contacts table (insert-only for anon/authenticated; NO public SELECT)
create table if not exists public.ticket_private_contacts (
  ticket_id text primary key references public.tickets(id) on delete cascade,
  student_phone text not null default '',
  created_at timestamptz not null default now()
);

alter table public.ticket_private_contacts enable row level security;
revoke all on public.ticket_private_contacts from anon, authenticated;
grant insert on public.ticket_private_contacts to anon, authenticated;

drop policy if exists "Allow insert private contact" on public.ticket_private_contacts;
create policy "Allow insert private contact" on public.ticket_private_contacts
  for insert to anon, authenticated with check (char_length(student_phone) <= 30);

-- Migrate any existing student_phone values out of public.tickets
insert into public.ticket_private_contacts (ticket_id, student_phone)
select id, student_phone from public.tickets
where coalesce(student_phone, '') <> ''
on conflict (ticket_id) do update set student_phone = excluded.student_phone;

update public.tickets set student_phone = '' where coalesce(student_phone, '') <> '';

-- 2. Passcode-gated RPC for authorized department / Dean phone retrieval
create or replace function public.get_department_ticket_phones(p_dept text, p_passcode text)
returns table (ticket_id text, student_phone text)
language plpgsql
security definer
set search_path = public
as $$
declare
  valid boolean := false;
begin
  if p_dept = 'DEAN' and p_passcode = 'DEAN813' then valid := true;
  elsif p_dept = 'IT' and p_passcode = 'IT813' then valid := true;
  elsif p_dept = 'HOSTEL' and p_passcode = 'HOS813' then valid := true;
  elsif p_dept = 'EXAM' and p_passcode = 'EXM813' then valid := true;
  elsif p_dept = 'MAINTENANCE' and p_passcode = 'MNT813' then valid := true;
  elsif p_dept = 'DISCIPLINARY' and p_passcode = 'DSC813' then valid := true;
  elsif p_dept = 'MEDICAL' and p_passcode = 'MED813' then valid := true;
  end if;

  if not valid then
    return;
  end if;

  if p_dept = 'DEAN' then
    return query
      select c.ticket_id, c.student_phone
      from public.ticket_private_contacts c;
  else
    return query
      select c.ticket_id, c.student_phone
      from public.ticket_private_contacts c
      join public.tickets t on t.id = c.ticket_id
      where t.category = p_dept;
  end if;
end;
$$;

grant execute on function public.get_department_ticket_phones(text, text) to anon, authenticated;

-- 3. Input validation constraints on tickets
alter table public.tickets drop constraint if exists chk_ticket_severity;
alter table public.tickets add constraint chk_ticket_severity
  check (severity in ('Low', 'Medium', 'High', 'Critical'));

alter table public.tickets drop constraint if exists chk_ticket_status;
alter table public.tickets add constraint chk_ticket_status
  check (status in ('Open', 'In Progress', 'Resolved'));

alter table public.tickets drop constraint if exists chk_ticket_query_len;
alter table public.tickets add constraint chk_ticket_query_len
  check (char_length(query_text) between 1 and 2000);