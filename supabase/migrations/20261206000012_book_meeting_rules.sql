-- book_meeting con tutte le regole insieme (unisce 20261206000010_meeting_availability e 20261206000011_meeting_assign):
-- lock per bambino, un solo colloquio attivo con la stessa maestra, prenotazione almeno 2 giorni prima,
-- spostamento solo entro meeting_change_days (Impostazioni, predefinito 7).
-- Da riapplicare se una migrazione successiva ridefinisce book_meeting senza queste regole. Dal 2026-12-08 la versione attuale è in 20261208000005_meeting_auto_confirm.sql.
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; f public.meeting_slots; moved integer := 0; days integer := public.meeting_change_days();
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
