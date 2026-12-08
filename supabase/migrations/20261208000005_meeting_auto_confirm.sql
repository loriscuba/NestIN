-- Autoconferma dei colloqui configurabile (Impostazioni → Colloqui: prenotazioni dei genitori).
-- school_prefs.meeting_auto_confirm: true = la prenotazione dei genitori è confermata subito (famiglia avvisata
-- con notify_family 'confermato'); false = resta 'attesa' finché la maestra conferma o rifiuta.
-- Attiva da subito (richiesta di Loris, 2026-12-08).
-- book_meeting = quella di 20261206000012_book_meeting_rules.sql + autoconferma: da qui in poi riapplicare QUESTA.

alter table public.school_prefs add column if not exists meeting_auto_confirm boolean not null default true;
update public.school_prefs set meeting_auto_confirm = true where id = 1;

-- Le famiglie non leggono school_prefs: NestApp usa questa funzione per i testi.
create or replace function public.meeting_auto_confirm() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select meeting_auto_confirm from public.school_prefs where id = 1), true);
$$;
revoke execute on function public.meeting_auto_confirm() from public, anon;
grant execute on function public.meeting_auto_confirm() to authenticated;

-- Avviso al personale: "Confermato in automatico." invece di "Da confermare." quando lo slot è già confermato.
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
      || coalesce(' con ' || s.teacher_name, '') || case when s.booking_status = 'confermato' then '. Confermato in automatico.' else '. Da confermare.' end;
  elsif p_kind = 'spostamento' then
    t := 'Colloquio spostato';
    b := kid_name || ': da ' || coalesce(private.it_day(f.date) || ' alle ' || f.time, 'un altro orario')
      || ' a ' || private.it_day(s.date) || ' alle ' || s.time
      || coalesce(' con ' || s.teacher_name, '') || case when s.booking_status = 'confermato' then '. Confermato in automatico.' else '. Da confermare.' end;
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

create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; f public.meeting_slots; moved integer := 0; days integer := public.meeting_change_days();
  v_auto boolean := public.meeting_auto_confirm(); kid_name text;
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
  if p_kid not in (select private.my_kid_ids()) then raise exception 'Bambino non della tua famiglia'; end if;
  -- Una prenotazione alla volta per bambino (due telefoni della stessa famiglia nello stesso istante).
  perform pg_advisory_xact_lock(hashtext('book_meeting'), p_kid);
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if not private.slot_visible_to(s, p_kid) then raise exception 'Orario non disponibile'; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' then raise exception 'Orario già prenotato da un''altra famiglia: sceglietene un altro'; end if;
  if s.date - private.today_rome() < 2 then raise exception 'Si prenota almeno 2 giorni prima'; end if;
  if exists (
    select 1 from public.meeting_slots o
    where o.booking_kid_id = p_kid and o.booking_status <> 'rifiutato' and o.date >= private.today_rome()
      and o.id <> p_slot and o.id is distinct from p_from
      and o.teacher_id is not distinct from s.teacher_id
  ) then
    raise exception 'Avete già un colloquio prenotato con questa maestra: usate Modifica per spostarlo';
  end if;
  if p_from is not null and p_from <> p_slot then
    select * into f from public.meeting_slots where id = p_from for update;
    if found and f.booking_kid_id = p_kid and f.booking_status <> 'rifiutato' and f.date - private.today_rome() < days then
      raise exception 'Mancano meno di % giorni al colloquio: per cambiarlo contattate la scuola', days;
    end if;
    update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
      where id = p_from and booking_kid_id = p_kid;
    get diagnostics moved = row_count;
  end if;
  -- Autoconferma: lo stato è già 'confermato'. Il trigger di stato direbbe "la maestra ha confermato":
  -- lo saltiamo e mandiamo alla famiglia il testo giusto qui sotto.
  if v_auto then perform set_config('nestin.skip_status_push', '1', true); end if;
  update public.meeting_slots set booking_kid_id = p_kid, booking_status = case when v_auto then 'confermato' else 'attesa' end,
    booking_note = nullif(left(trim(p_note), 300), ''), booked_at = now(), reminder_sent_at = null
    where id = p_slot;
  if v_auto then
    perform set_config('nestin.skip_status_push', '', true);
    select split_part(name, ' ', 1) into kid_name from public.kids where id = p_kid;
    perform private.notify_family(p_kid, 'confermato', 'Colloquio confermato',
      'Prenotazione confermata: ' || private.it_day(s.date) || ' alle ' || s.time
        || coalesce(' con ' || s.teacher_name, ' con la maestra') || ' per ' || coalesce(kid_name, 'vostro figlio') || '.', p_slot);
  end if;
  if moved > 0 then
    perform private.notify_meeting('spostamento', p_slot, p_kid, p_from);
  else
    perform private.notify_meeting('prenotazione', p_slot, p_kid);
  end if;
end $$;
revoke execute on function public.book_meeting(bigint, integer, text, bigint) from public, anon;
grant execute on function public.book_meeting(bigint, integer, text, bigint) to authenticated;
