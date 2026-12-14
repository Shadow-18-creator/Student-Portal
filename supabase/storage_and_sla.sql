-- Step 3: Supabase Storage Bucket for Ticket Photo Attachments (Private + Strict Limits)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ticket-attachments',
  'ticket-attachments',
  false,
  5242880, -- 5 MB max file size
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- Remove public anonymous read access; viewing uses short-lived signed URLs from /api/attachments
drop policy if exists "Public read ticket attachments" on storage.objects;

drop policy if exists "Allow upload ticket attachments" on storage.objects;
create policy "Allow upload ticket attachments"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'ticket-attachments'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] ~ '^TKT-[A-Za-z0-9_-]+$'
    and lower(coalesce(metadata->>'mimetype', '')) in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
    and coalesce((metadata->>'size')::bigint, 0) > 0
    and coalesce((metadata->>'size')::bigint, 0) <= 5242880
  );

-- Step 4: Automated SLA Escalation Column + Function
alter table public.tickets
  add column if not exists escalated_at timestamptz;

create or replace function public.escalate_overdue_tickets()
returns table (escalated_id text, dept text)
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  sla_h int;
  new_event jsonb;
begin
  for rec in
    select id, category, remark, timeline, created_at
    from public.tickets
    where status <> 'Resolved'
      and escalated_at is null
  loop
    sla_h := case rec.category
      when 'MEDICAL' then 1
      when 'DISCIPLINARY' then 2
      when 'EXAM' then 4
      when 'HOSTEL' then 6
      when 'MAINTENANCE' then 8
      when 'IT' then 12
      else 24
    end;

    if rec.created_at + make_interval(hours => sla_h) <= now() then
      new_event := jsonb_build_object(
        'action', 'Auto-escalated to Dean (SLA exceeded ' || sla_h || 'h)',
        'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      );
      update public.tickets
      set
        escalated_at = now(),
        remark = case
          when coalesce(remark, '') = '' then '[AUTO-ESCALATED] SLA exceeded ' || sla_h || 'h'
          else remark || E'\n[AUTO-ESCALATED] SLA exceeded ' || sla_h || 'h'
        end,
        timeline = coalesce(timeline, '[]'::jsonb) || jsonb_build_array(new_event)
      where id = rec.id;

      escalated_id := rec.id;
      dept := rec.category;
      return next;
    end if;
  end loop;
end;
$$;

grant execute on function public.escalate_overdue_tickets() to anon, authenticated;