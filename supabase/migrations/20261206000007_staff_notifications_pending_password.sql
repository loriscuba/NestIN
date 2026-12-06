-- Le notifiche si creano anche per chi deve ancora cambiare la password provvisoria:
-- le vedrà (RLS con private.can) appena entra e la cambia.
create or replace function private.staff_can(p_user uuid, p_sections text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    join public.role_permissions p on p.role = s.role and p.allowed and p.section = any (p_sections)
    where s.user_id = p_user and s.active
      and private.module_on(p.section) and private.visible('nestin', p.section)
  );
$$;
revoke execute on function private.staff_can(uuid, text[]) from public, anon, authenticated;

create or replace function private.notify_meeting(p_kind text, p_slot bigint, p_kid integer, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.meeting_slots;
  f public.meeting_slots;
  kid_name text;
  teachers uuid[];
  t text;
  b text;
  ids bigint[];
begin
  select * into s from public.meeting_slots where id = p_slot;
  if not found then return; end if;
  if p_from is not null then select * into f from public.meeting_slots where id = p_from; end if;
  select name into kid_name from public.kids where id = p_kid;
  kid_name := coalesce(kid_name, 'Un bambino');

  -- Maestre interessate: quella dello slot (e dello slot di prima, se spostato) o, se manca, quelle
  -- collegate alla classe dello slot o al bambino.
  select array_agg(distinct x) into teachers from (
    select s.teacher_id x where s.teacher_id is not null
    union select f.teacher_id where f.teacher_id is not null
    union select tl.teacher_id from public.teacher_links tl
      where s.teacher_id is null and (tl.class_id = s.class_id or tl.kid_id = p_kid)
  ) q;

  if p_kind = 'prenotazione' then
    t := 'Nuova prenotazione colloquio';
    b := kid_name || ': ' || private.it_day(s.date) || ' alle ' || s.time
      || coalesce(' con ' || s.teacher_name, '') || '. Da confermare.';
  elsif p_kind = 'spostamento' then
    t := 'Colloquio spostato';
    b := kid_name || ': da ' || coalesce(private.it_day(f.date) || ' alle ' || f.time, 'un altro orario')
      || ' a ' || private.it_day(s.date) || ' alle ' || s.time
      || coalesce(' con ' || s.teacher_name, '') || '. Da confermare.';
  else
    t := 'Colloquio annullato';
    b := kid_name || ': la famiglia ha annullato il colloquio di ' || private.it_day(s.date) || ' alle ' || s.time
      || coalesce(' con ' || s.teacher_name, '') || '. L’orario è di nuovo libero.';
  end if;
  if p_kind <> 'annullamento' and s.booking_note is not null then
    b := b || ' Nota: «' || left(s.booking_note, 120) || case when length(s.booking_note) > 120 then '…' else '' end || '»';
  end if;

  with r as (
    select st.user_id from public.staff st
    where st.active
      and (st.role = 'admin' or st.user_id = any (coalesce(teachers, '{}')))
      and private.staff_can(st.user_id, array['agenda', 'colloqui'])
  ), ins as (
    insert into public.staff_notifications (user_id, kind, slot_id, kid_id, title, body, link)
    select r.user_id, p_kind, p_slot, p_kid, t, b, '/agenda' from r
    returning id
  )
  select array_agg(id) into ids from ins;

  if ids is not null then
    perform private.call_push(jsonb_build_object('action', 'staff', 'ids', to_jsonb(ids)));
  end if;
end $$;
revoke execute on function private.notify_meeting(text, bigint, integer, bigint) from public, anon, authenticated;

