-- Colloqui: la scuola assegna uno slot libero a un bambino (es. nonni o genitori senza app che telefonano),
-- lo libera o lo sposta. In più: fino a quanti giorni prima i genitori possono modificare o annullare
-- la propria prenotazione (Impostazioni, predefinito 7).
--
-- - assign_meeting(slot, bambino, [slot di prima]) e release_meeting(slot): solo personale con Agenda o Colloqui.
--   L'Amministratore assegna qualunque orario a qualunque bambino; l'Insegnante solo i propri orari
--   ai propri bambini. L'assegnazione è già confermata e la famiglia riceve un avviso push (se ha NestApp).
-- - school_prefs.meeting_change_days: letto dalle famiglie con meeting_change_days() (non vedono school_prefs).

alter table public.school_prefs add column if not exists meeting_change_days integer not null default 7;
alter table public.school_prefs drop constraint if exists school_prefs_meeting_change_days_check;
alter table public.school_prefs add constraint school_prefs_meeting_change_days_check check (meeting_change_days between 0 and 60);

create or replace function public.meeting_change_days() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select meeting_change_days from public.school_prefs where id = 1), 7);
$$;
revoke execute on function public.meeting_change_days() from public, anon;
grant execute on function public.meeting_change_days() to authenticated;

-- L'insegnante segue questo bambino? (collegata alla sua classe o a lui direttamente)
create or replace function private.teacher_has_kid(p_user uuid, p_kid integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teacher_links tl
    where tl.teacher_id = p_user
      and (tl.kid_id = p_kid or tl.class_id in (select ck.class_id from public.class_kids ck where ck.kid_id = p_kid))
  );
$$;
revoke execute on function private.teacher_has_kid(uuid, integer) from public, anon, authenticated;

-- Lo slot è dell'insegnante? (creato da lei, o vecchio slot senza maestra di una sezione delle sue classi)
create or replace function private.teacher_has_slot(p_user uuid, s public.meeting_slots) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when s.teacher_id is not null then s.teacher_id = p_user
    else exists (
      select 1 from public.teacher_links tl
      left join public.class_kids ck on ck.kid_id = tl.kid_id
      join public.classes c on c.id = coalesce(tl.class_id, ck.class_id)
      where tl.teacher_id = p_user and c.sec = s.sec
    ) end;
$$;
revoke execute on function private.teacher_has_slot(uuid, public.meeting_slots) from public, anon, authenticated;

-- Avviso push di "confermato" sospeso quando l'assegnazione manda già il suo messaggio.
create or replace function private.meeting_status_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('nestin.skip_status_push', true), '') = '1' then return new; end if;
  if new.booking_kid_id is not null and new.booking_status in ('confermato', 'rifiutato')
     and new.booking_status is distinct from old.booking_status then
    perform private.call_push(jsonb_build_object('action', 'status', 'slotId', new.id));
  end if;
  return new;
end $$;

-- Personale: assegna (o sposta, con p_from) un colloquio a un bambino. Confermato subito.
create or replace function public.assign_meeting(p_slot bigint, p_kid integer, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  admin boolean := private.is_admin();
  s public.meeting_slots;
  f public.meeting_slots;
  other public.meeting_slots;
  kid_name text;
  t text;
  b text;
begin
  if not (private.is_staff() and private.can_any(array['agenda', 'colloqui'])) then raise exception 'Non hai il permesso di gestire i colloqui'; end if;
  select name into kid_name from public.kids where id = p_kid;
  if kid_name is null then raise exception 'Bambino non trovato'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if s.date < private.today_rome() then raise exception 'Orario già passato'; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' and s.booking_kid_id <> p_kid then
    raise exception 'Orario già prenotato da un''altra famiglia';
  end if;
  if not admin and not (private.teacher_has_slot(me, s) and private.teacher_has_kid(me, p_kid)) then
    raise exception 'Puoi assegnare solo i tuoi orari ai tuoi bambini';
  end if;

  if p_from is not null and p_from <> p_slot then
    select * into f from public.meeting_slots where id = p_from for update;
    if not found or f.booking_kid_id is distinct from p_kid then raise exception 'Prenotazione di partenza non trovata'; end if;
    if not admin and not private.teacher_has_slot(me, f) then raise exception 'Puoi spostare solo i tuoi colloqui'; end if;
    update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
      where id = p_from;
  else
    -- Uno slot per bambino: se ha già un colloquio futuro con la stessa maestra, va spostato, non duplicato.
    select * into other from public.meeting_slots
      where booking_kid_id = p_kid and booking_status <> 'rifiutato' and id <> p_slot
        and date >= private.today_rome() and teacher_id is not distinct from s.teacher_id
      order by date, time limit 1;
    if found then
      raise exception '% ha già un colloquio % alle %: usa Sposta', kid_name, private.it_day(other.date), other.time;
    end if;
  end if;

  perform set_config('nestin.skip_status_push', '1', true);
  update public.meeting_slots set booking_kid_id = p_kid, booking_status = 'confermato',
    booking_note = case when booking_kid_id = p_kid then booking_note end, booked_at = now(), reminder_sent_at = null
    where id = p_slot;
  perform set_config('nestin.skip_status_push', '', true);

  if f.id is not null then
    t := 'Colloquio spostato';
    b := 'La scuola ha spostato il colloquio di ' || split_part(kid_name, ' ', 1) || coalesce(' con ' || s.teacher_name, '')
      || ' a ' || private.it_day(s.date) || ' alle ' || s.time || '.';
  else
    t := 'Colloquio fissato';
    b := 'La scuola ha fissato il colloquio di ' || split_part(kid_name, ' ', 1) || coalesce(' con ' || s.teacher_name, '')
      || ': ' || private.it_day(s.date) || ' alle ' || s.time || '.';
  end if;
  perform private.call_push(jsonb_build_object('action', 'family', 'kidId', p_kid, 'title', t, 'body', b, 'tag', 'status-' || s.id));
end $$;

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
  if not private.is_admin() and not private.teacher_has_slot(me, s) then raise exception 'Puoi liberare solo i tuoi colloqui'; end if;
  update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
    where id = p_slot;
  if s.booking_status <> 'rifiutato' and s.date >= private.today_rome() then
    select name into kid_name from public.kids where id = s.booking_kid_id;
    perform private.call_push(jsonb_build_object('action', 'family', 'kidId', s.booking_kid_id,
      'title', 'Colloquio annullato',
      'body', 'La scuola ha annullato il colloquio di ' || coalesce(split_part(kid_name, ' ', 1), 'vostro figlio') || ' di '
        || private.it_day(s.date) || ' alle ' || s.time || '. Potete sceglierne un altro in NestApp.',
      'tag', 'status-' || s.id));
  end if;
end $$;

revoke execute on function public.assign_meeting(bigint, integer, bigint), public.release_meeting(bigint) from public, anon;
grant execute on function public.assign_meeting(bigint, integer, bigint), public.release_meeting(bigint) to authenticated;

-- Genitore: prenota (o sposta). Prenotare: almeno 2 giorni prima. Spostare: entro meeting_change_days.
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; f public.meeting_slots; moved integer := 0; days integer := public.meeting_change_days();
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
  if p_kid not in (select private.my_kid_ids()) then raise exception 'Bambino non della tua famiglia'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if not private.slot_visible_to(s, p_kid) then raise exception 'Orario non disponibile'; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' then raise exception 'Orario già prenotato'; end if;
  if s.date - private.today_rome() < 2 then raise exception 'Si prenota almeno 2 giorni prima'; end if;
  if p_from is not null and p_from <> p_slot then
    select * into f from public.meeting_slots where id = p_from for update;
    if found and f.booking_kid_id = p_kid and f.booking_status <> 'rifiutato' and f.date - private.today_rome() < days then
      raise exception 'Mancano meno di % giorni al colloquio: per cambiarlo contattate la scuola', days;
    end if;
    update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
      where id = p_from and booking_kid_id = p_kid;
    get diagnostics moved = row_count;
  end if;
  update public.meeting_slots set booking_kid_id = p_kid, booking_status = 'attesa',
    booking_note = nullif(left(trim(p_note), 300), ''), booked_at = now(), reminder_sent_at = null
    where id = p_slot;
  if moved > 0 then
    perform private.notify_meeting('spostamento', p_slot, p_kid, p_from);
  else
    perform private.notify_meeting('prenotazione', p_slot, p_kid);
  end if;
end $$;

-- Genitore: annulla (entro meeting_change_days; una richiesta rifiutata si toglie sempre).
create or replace function public.cancel_meeting(p_slot bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; days integer := public.meeting_change_days();
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found or s.booking_kid_id is null or s.booking_kid_id not in (select private.my_kid_ids()) then
    raise exception 'Prenotazione non trovata';
  end if;
  if s.booking_status <> 'rifiutato' and s.date - private.today_rome() < days then
    raise exception 'Mancano meno di % giorni al colloquio: per annullarlo contattate la scuola', days;
  end if;
  update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
    where id = p_slot;
  if s.booking_status <> 'rifiutato' then
    perform private.notify_meeting('annullamento', p_slot, s.booking_kid_id);
  end if;
end $$;
