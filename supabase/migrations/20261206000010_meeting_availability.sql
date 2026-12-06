-- Colloqui: disponibilità a fasce della maestra e prenotazioni più sicure.
--
-- 1. Personale: tutti quelli con Colloqui/Agenda leggono tutto, ma un'Insegnante crea, modifica ed elimina
--    solo i propri slot (teacher_id = sé stessa, o slot vecchi senza maestra). L'Amministratore tutto.
-- 2. Famiglia: vede solo gli slot liberi (o rifiutati, quindi di nuovo liberi) prenotabili dai figli e le
--    proprie prenotazioni. Uno slot preso da un'altra famiglia sparisce, e con lui nome e nota dell'altro bambino.
-- 3. book_meeting: un solo colloquio attivo per bambino con la stessa maestra (spostare resta possibile),
--    e due prenotazioni contemporanee dello stesso bambino non passano entrambe (lock per bambino).
--    Lo slot stesso era già bloccato con FOR UPDATE: due famiglie sullo stesso orario → la seconda riceve
--    "Orario già prenotato".

-- 1. Personale
drop policy if exists "meeting_slots: personale" on public.meeting_slots;

create policy "meeting_slots: personale legge" on public.meeting_slots
  for select to authenticated using ((select private.can_any(array['colloqui', 'agenda'])));

create policy "meeting_slots: personale crea i propri" on public.meeting_slots
  for insert to authenticated with check (
    (select private.can_any(array['colloqui', 'agenda']))
    and ((select private.is_admin()) or teacher_id = (select auth.uid()))
  );

create policy "meeting_slots: personale modifica i propri" on public.meeting_slots
  for update to authenticated
  using (
    (select private.can_any(array['colloqui', 'agenda']))
    and ((select private.is_admin()) or teacher_id is null or teacher_id = (select auth.uid()))
  )
  with check (
    (select private.can_any(array['colloqui', 'agenda']))
    and ((select private.is_admin()) or teacher_id is null or teacher_id = (select auth.uid()))
  );

create policy "meeting_slots: personale elimina i propri" on public.meeting_slots
  for delete to authenticated using (
    (select private.can_any(array['colloqui', 'agenda']))
    and ((select private.is_admin()) or teacher_id is null or teacher_id = (select auth.uid()))
  );

-- 2. Famiglia
drop policy if exists "meeting_slots: la famiglia vede i propri" on public.meeting_slots;

create policy "meeting_slots: la famiglia vede liberi e propri" on public.meeting_slots
  for select to authenticated using (
    (select private.visible('nestapp', 'colloqui'))
    and (
      booking_kid_id in (select private.my_kid_ids())
      or (
        (booking_kid_id is null or booking_status = 'rifiutato')
        and exists (select 1 from private.my_kid_ids() k(id) where private.slot_visible_to(meeting_slots, k.id))
      )
    )
  );

-- 3. Prenotazione
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; moved integer := 0;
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
    update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
      where id = p_from and booking_kid_id = p_kid and date - private.today_rome() >= 2;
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
revoke execute on function public.book_meeting(bigint, integer, text, bigint) from public, anon;
grant execute on function public.book_meeting(bigint, integer, text, bigint) to authenticated;
