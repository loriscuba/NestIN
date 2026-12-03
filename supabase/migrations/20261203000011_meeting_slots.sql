-- Colloqui genitori-maestra su Supabase: gli slot creati dalle maestre in NestIN e le prenotazioni
-- fatte dai genitori in NestApp, con conferma della maestra.
--
-- Chi vede/scrive cosa:
-- - personale attivo (Amministratore e Insegnanti): legge e scrive tutto (crea slot, conferma, rifiuta);
-- - famiglia: legge solo gli slot che i propri figli possono prenotare (per bambino, per classe o per sezione)
--   e quelli già prenotati dai propri figli. Prenota e annulla SOLO con le funzioni book_meeting e
--   cancel_meeting, che controllano: figlio proprio, slot libero e visibile, almeno 2 giorni di anticipo.

create table public.meeting_slots (
  id bigint primary key,                       -- generato dall'app (come nel localStorage)
  sec text not null check (sec in ('farm', 'jungle', 'ocean')),
  date date not null,
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  mins integer not null check (mins between 5 and 240),
  teacher_id uuid references auth.users on delete set null,
  teacher_name text,
  class_id integer references public.classes on delete cascade,
  kid_ids integer[],
  booking_kid_id integer references public.kids on delete set null,
  booking_status text check (booking_status in ('attesa', 'confermato', 'rifiutato')),
  booking_note text check (length(booking_note) <= 300),
  booked_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  check ((booking_kid_id is null) = (booking_status is null))
);
create index meeting_slots_date_idx on public.meeting_slots (date);
create index meeting_slots_booking_kid_idx on public.meeting_slots (booking_kid_id);
create index meeting_slots_class_idx on public.meeting_slots (class_id);
alter table public.meeting_slots enable row level security;

-- Figli della famiglia collegata.
create function private.my_kid_ids() returns setof integer
language sql stable security definer set search_path = '' as $$
  select k.id from public.kids k where k.family_id in (select private.my_family_ids());
$$;
revoke execute on function private.my_kid_ids() from public, anon;
grant execute on function private.my_kid_ids() to authenticated;

-- Lo slot è prenotabile dalla famiglia di questo bambino? (stessa regola di slotVisibleTo nell'app)
create function private.slot_visible_to(s public.meeting_slots, p_kid integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when s.kid_ids is not null then p_kid = any (s.kid_ids)
    when s.class_id is not null then exists (select 1 from public.class_kids ck where ck.class_id = s.class_id and ck.kid_id = p_kid)
    else exists (select 1 from public.kids k where k.id = p_kid and k.sec = s.sec)
  end;
$$;
revoke execute on function private.slot_visible_to(public.meeting_slots, integer) from public, anon;
grant execute on function private.slot_visible_to(public.meeting_slots, integer) to authenticated;

create policy "meeting_slots: personale" on public.meeting_slots
  for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "meeting_slots: la famiglia vede i propri" on public.meeting_slots
  for select to authenticated using (
    booking_kid_id in (select private.my_kid_ids())
    or exists (select 1 from private.my_kid_ids() k(id) where private.slot_visible_to(meeting_slots, k.id))
  );

-- Oggi in Italia (le date dei colloqui sono date locali).
create function private.today_rome() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- Genitore: prenota uno slot per il proprio figlio (o sposta, liberando lo slot precedente p_from).
create function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  if p_kid not in (select private.my_kid_ids()) then raise exception 'Bambino non della tua famiglia'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if not private.slot_visible_to(s, p_kid) then raise exception 'Orario non disponibile'; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' then raise exception 'Orario già prenotato'; end if;
  if s.date - private.today_rome() < 2 then raise exception 'Si prenota almeno 2 giorni prima'; end if;
  if p_from is not null then
    update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
      where id = p_from and booking_kid_id = p_kid and date - private.today_rome() >= 2;
  end if;
  update public.meeting_slots set booking_kid_id = p_kid, booking_status = 'attesa',
    booking_note = nullif(left(trim(p_note), 300), ''), booked_at = now(), reminder_sent_at = null
    where id = p_slot;
end $$;

-- Genitore: annulla la prenotazione del proprio figlio (fino a 2 giorni prima).
create function public.cancel_meeting(p_slot bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found or s.booking_kid_id is null or s.booking_kid_id not in (select private.my_kid_ids()) then
    raise exception 'Prenotazione non trovata';
  end if;
  if s.booking_status <> 'rifiutato' and s.date - private.today_rome() < 2 then
    raise exception 'Mancano meno di 2 giorni: contatta la scuola';
  end if;
  update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
    where id = p_slot;
end $$;

revoke execute on function public.book_meeting(bigint, integer, text, bigint) from public, anon;
revoke execute on function public.cancel_meeting(bigint) from public, anon;
grant execute on function public.book_meeting(bigint, integer, text, bigint) to authenticated;
grant execute on function public.cancel_meeting(bigint) to authenticated;

alter publication supabase_realtime add table public.meeting_slots;

-- NestApp: la famiglia legge il nome delle classi dei propri figli (per "Classe Farm" e per filtrare gli slot).
create policy "classes: la famiglia vede le classi dei figli" on public.classes
  for select to authenticated using (id in (select ck.class_id from public.class_kids ck where ck.kid_id in (select private.my_kid_ids())));
