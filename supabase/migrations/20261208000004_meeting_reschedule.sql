-- Colloqui: la scuola cancella o sposta un colloquio già prenotato, anche a ridosso della data.
-- Il limite di meeting_change_days (predefinito 7 giorni) vale solo per i genitori in NestApp.
--
-- - release_meeting(slot): l'Insegnante libera solo colloqui suoi E di un suo bambino
--   (prima bastava che lo slot fosse suo). L'Amministratore libera tutto.
-- - reschedule_meeting(slot, data, ora): sposta il colloquio a un giorno/orario nuovo cambiando
--   lo slot stesso (non serve avere altri slot liberi). Confermato, la famiglia riceve l'avviso.

create or replace function private.time_mins(t text) returns integer
language sql immutable set search_path = '' as $$
  select split_part(t, ':', 1)::integer * 60 + split_part(t, ':', 2)::integer;
$$;
revoke execute on function private.time_mins(text) from public, anon, authenticated;

-- Personale: libera un colloquio prenotato o assegnato. La famiglia riceve un avviso.
create or replace function public.release_meeting(p_slot bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.meeting_slots;
  kid_name text;
begin
  if not (private.is_staff() and private.can_any(array['agenda', 'colloqui'])) then raise exception 'Non hai il permesso di gestire i colloqui'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if s.booking_kid_id is null then return; end if;
  if not private.is_admin()
     and not (private.teacher_has_slot(me, s) and private.teacher_has_kid(me, s.booking_kid_id)) then
    raise exception 'Puoi cancellare solo i colloqui dei tuoi bambini';
  end if;
  update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
    where id = p_slot;
  if s.booking_status <> 'rifiutato' and s.date >= private.today_rome() then
    select name into kid_name from public.kids where id = s.booking_kid_id;
    perform private.notify_family(s.booking_kid_id, 'annullato', 'Colloquio annullato',
      'La scuola ha annullato il colloquio di ' || coalesce(split_part(kid_name, ' ', 1), 'vostro figlio') || ' di '
        || private.it_day(s.date) || ' alle ' || s.time || '. Potete sceglierne un altro in NestApp.', s.id);
  end if;
end $$;

-- Personale: sposta un colloquio prenotato a un nuovo giorno e orario (stessa maestra, stessa durata).
create or replace function public.reschedule_meeting(p_slot bigint, p_date date, p_time text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.meeting_slots;
  clash public.meeting_slots;
  kid_name text;
  t0 integer;
begin
  if not (private.is_staff() and private.can_any(array['agenda', 'colloqui'])) then raise exception 'Non hai il permesso di gestire i colloqui'; end if;
  if p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Orario non valido'; end if;
  if p_date is null or p_date < private.today_rome() then raise exception 'Scegli un giorno da oggi in poi'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if s.booking_kid_id is null or s.booking_status = 'rifiutato' then raise exception 'Questo orario non ha un colloquio da spostare'; end if;
  if not private.is_admin()
     and not (private.teacher_has_slot(me, s) and private.teacher_has_kid(me, s.booking_kid_id)) then
    raise exception 'Puoi spostare solo i colloqui dei tuoi bambini';
  end if;
  if s.date = p_date and s.time = p_time then return; end if;

  -- Niente sovrapposizioni con un altro colloquio della stessa maestra.
  t0 := private.time_mins(p_time);
  select * into clash from public.meeting_slots o
    where o.id <> s.id and o.date = p_date and o.teacher_id is not distinct from s.teacher_id
      and (s.teacher_id is not null or o.sec = s.sec)
      and private.time_mins(o.time) < t0 + s.mins and t0 < private.time_mins(o.time) + o.mins
    order by o.time limit 1;
  if found then
    raise exception 'C''è già un orario % alle %: scegline un altro', private.it_day(clash.date), clash.time;
  end if;

  perform set_config('nestin.skip_status_push', '1', true);
  update public.meeting_slots set date = p_date, time = p_time, booking_status = 'confermato', reminder_sent_at = null
    where id = p_slot;
  perform set_config('nestin.skip_status_push', '', true);

  select name into kid_name from public.kids where id = s.booking_kid_id;
  perform private.notify_family(s.booking_kid_id, 'spostato', 'Colloquio spostato',
    'La scuola ha spostato il colloquio di ' || coalesce(split_part(kid_name, ' ', 1), 'vostro figlio') || coalesce(' con ' || s.teacher_name, '')
      || ' a ' || private.it_day(p_date) || ' alle ' || p_time || '.', s.id);
end $$;

revoke execute on function public.reschedule_meeting(bigint, date, text) from public, anon;
grant execute on function public.reschedule_meeting(bigint, date, text) to authenticated;
