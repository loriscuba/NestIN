-- Notifiche al personale di NestIN quando un genitore prenota, sposta o annulla un colloquio da NestApp.
--
-- staff_notifications: una riga per destinatario (campanella in NestIN, segnata come letta dal destinatario).
--   Destinatari: Amministratori + maestra dello slot (o, se lo slot non ha maestra, le maestre collegate
--   alla classe o al bambino), solo se attivi e con la sezione Agenda o Colloqui permessa (modulo acceso,
--   sezione visibile, ruolo abilitato: stessa regola di private.can).
--   Ognuno vede, segna come lette e cancella solo le proprie. Le righe le scrive solo il database
--   (book_meeting / cancel_meeting), mai l'app.
-- Push: le stesse notifiche arrivano sul telefono/computer del personale via push-send (action "staff").

create table public.staff_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('prenotazione', 'spostamento', 'annullamento')),
  slot_id bigint references public.meeting_slots on delete set null,
  kid_id integer references public.kids on delete set null,
  title text not null,
  body text not null,
  link text not null default '/agenda',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index staff_notifications_user_idx on public.staff_notifications (user_id, created_at desc);
create index staff_notifications_slot_idx on public.staff_notifications (slot_id);
create index staff_notifications_kid_idx on public.staff_notifications (kid_id);
alter table public.staff_notifications enable row level security;

-- Dall'app si legge, si segna come letta (solo read_at) e si cancella. Niente inserimenti.
revoke all on public.staff_notifications from anon, authenticated;
grant select, delete on public.staff_notifications to authenticated;
grant update (read_at) on public.staff_notifications to authenticated;

create policy "staff_notifications: le proprie" on public.staff_notifications
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.can_any(array['agenda', 'colloqui'])));
create policy "staff_notifications: segna come lette le proprie" on public.staff_notifications
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.can_any(array['agenda', 'colloqui'])))
  with check (user_id = (select auth.uid()));
create policy "staff_notifications: cancella le proprie" on public.staff_notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.staff_notifications;

-- Questo membro del personale può usare la sezione? (come private.can, ma per un altro utente)
create function private.staff_can(p_user uuid, p_sections text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    join public.role_permissions p on p.role = s.role and p.allowed and p.section = any (p_sections)
    where s.user_id = p_user and s.active and not s.must_change_password
      and private.module_on(p.section) and private.visible('nestin', p.section)
  );
$$;
revoke execute on function private.staff_can(uuid, text[]) from public, anon, authenticated;

-- "lunedì 15 dicembre" (il database non ha la lingua italiana per to_char).
create function private.it_day(d date) returns text
language sql immutable set search_path = '' as $$
  select (array['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'])[extract(dow from d)::int + 1]
    || ' ' || extract(day from d)::int || ' '
    || (array['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'])[extract(month from d)::int];
$$;

-- Crea le notifiche per il personale interessato e le manda anche come push.
-- p_kind: 'prenotazione' | 'spostamento' (p_from = slot di prima) | 'annullamento'.
create function private.notify_meeting(p_kind text, p_slot bigint, p_kid integer, p_from bigint default null)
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
    where st.active and not st.must_change_password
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

-- Genitore: prenota (o sposta) → notifica al personale.
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; moved integer := 0;
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
  if p_kid not in (select private.my_kid_ids()) then raise exception 'Bambino non della tua famiglia'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if not private.slot_visible_to(s, p_kid) then raise exception 'Orario non disponibile'; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' then raise exception 'Orario già prenotato'; end if;
  if s.date - private.today_rome() < 2 then raise exception 'Si prenota almeno 2 giorni prima'; end if;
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

-- Genitore: annulla → notifica al personale (non se la maestra l'aveva già rifiutata).
create or replace function public.cancel_meeting(p_slot bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found or s.booking_kid_id is null or s.booking_kid_id not in (select private.my_kid_ids()) then
    raise exception 'Prenotazione non trovata';
  end if;
  if s.booking_status <> 'rifiutato' and s.date - private.today_rome() < 2 then
    raise exception 'Mancano meno di 2 giorni: contatta la scuola';
  end if;
  update public.meeting_slots set booking_kid_id = null, booking_status = null, booking_note = null, booked_at = null, reminder_sent_at = null
    where id = p_slot;
  if s.booking_status <> 'rifiutato' then
    perform private.notify_meeting('annullamento', p_slot, s.booking_kid_id);
  end if;
end $$;
