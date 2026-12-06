-- Colloqui: disponibilità a fasce della maestra e prenotazioni più sicure.
--
-- 1. Personale: tutti quelli con Colloqui/Agenda leggono tutto, ma un'Insegnante crea, modifica ed elimina
--    solo i propri slot (teacher_id = sé stessa, o slot vecchi senza maestra). L'Amministratore tutto.
-- 2. Famiglia: vede solo gli slot liberi (o rifiutati, quindi di nuovo liberi) prenotabili dai figli e le
--    proprie prenotazioni. Uno slot preso da un'altra famiglia sparisce, e con lui nome e nota dell'altro bambino.
-- 3. book_meeting: vedi 20261206000012_book_meeting_rules.sql.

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

-- 3. Prenotazione: book_meeting con lock per bambino e un colloquio attivo per maestra è in
--    20261206000012_book_meeting_rules.sql (unito alle regole di preavviso dell'assegnazione dall'agenda).
