-- Notifiche ai genitori dentro NestApp (campanella) oltre alla push sul telefono.
--
-- family_notifications: una riga per famiglia, scritta solo dal database, mai dall'app.
--   La famiglia la legge, la segna come letta (solo read_at) e la cancella; vede solo le proprie.
-- private.notify_family(bambino, tipo, titolo, testo): scrive la riga e manda la push (push-send, azione "family"),
--   così campanella e telefono dicono la stessa cosa. La usano:
--   - la maestra conferma o rifiuta (trigger meeting_status_push: ora il testo lo compone il database);
--   - la scuola fissa, sposta o annulla dall'Agenda (assign_meeting / release_meeting);
--   - il promemoria di 2 giorni prima (private.send_meeting_reminders, pg_cron alle 17:00 UTC).

create table public.family_notifications (
  id bigint generated always as identity primary key,
  family_id integer not null references public.families on delete cascade,
  kid_id integer references public.kids on delete set null,
  slot_id bigint references public.meeting_slots on delete set null,
  kind text not null check (kind in ('confermato', 'rifiutato', 'fissato', 'spostato', 'annullato', 'promemoria')),
  title text not null,
  body text not null,
  link text not null default '/',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index family_notifications_family_idx on public.family_notifications (family_id, created_at desc);
create index family_notifications_kid_idx on public.family_notifications (kid_id);
create index family_notifications_slot_idx on public.family_notifications (slot_id);
alter table public.family_notifications enable row level security;

revoke all on public.family_notifications from anon, authenticated;
grant select, delete on public.family_notifications to authenticated;
grant update (read_at) on public.family_notifications to authenticated;

create policy "family_notifications: le proprie" on public.family_notifications
  for select to authenticated using (family_id in (select private.my_family_ids()));
create policy "family_notifications: segna come lette le proprie" on public.family_notifications
  for update to authenticated using (family_id in (select private.my_family_ids()))
  with check (family_id in (select private.my_family_ids()));
create policy "family_notifications: cancella le proprie" on public.family_notifications
  for delete to authenticated using (family_id in (select private.my_family_ids()));

alter publication supabase_realtime add table public.family_notifications;

-- Scrive la notifica per la famiglia del bambino e manda la push ai suoi telefoni.
create or replace function private.notify_family(p_kid integer, p_kind text, p_title text, p_body text, p_slot bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare fam integer;
begin
  select family_id into fam from public.kids where id = p_kid;
  if fam is null then return; end if;
  insert into public.family_notifications (family_id, kid_id, slot_id, kind, title, body)
    values (fam, p_kid, p_slot, p_kind, p_title, p_body);
  perform private.call_push(jsonb_build_object('action', 'family', 'kidId', p_kid, 'title', p_title, 'body', p_body,
    'tag', coalesce('status-' || p_slot, 'family-' || p_kid)));
end $$;
revoke execute on function private.notify_family(integer, text, text, text, bigint) from public, anon, authenticated;

-- La maestra conferma o rifiuta → campanella + push alla famiglia.
create or replace function private.meeting_status_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kid_name text; who text;
begin
  if coalesce(current_setting('nestin.skip_status_push', true), '') = '1' then return new; end if;
  if new.booking_kid_id is not null and new.booking_status in ('confermato', 'rifiutato')
     and new.booking_status is distinct from old.booking_status then
    select split_part(name, ' ', 1) into kid_name from public.kids where id = new.booking_kid_id;
    who := coalesce(new.teacher_name, 'La maestra');
    if new.booking_status = 'confermato' then
      perform private.notify_family(new.booking_kid_id, 'confermato', 'Colloquio confermato',
        who || ' ha confermato il colloquio per ' || coalesce(kid_name, 'vostro figlio') || ': '
          || private.it_day(new.date) || ' alle ' || new.time || '.', new.id);
    else
      perform private.notify_family(new.booking_kid_id, 'rifiutato', 'Colloquio da spostare',
        who || ' non può ' || private.it_day(new.date) || ' alle ' || new.time
          || '. Scegliete un altro orario in NestApp.', new.id);
    end if;
  end if;
  return new;
end $$;

-- Promemoria 2 giorni prima (prima lo faceva push-send; ora anche nella campanella).
create or replace function private.send_meeting_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots; kid_name text; n integer := 0;
begin
  for s in select * from public.meeting_slots
    where date = private.today_rome() + 2 and booking_kid_id is not null
      and booking_status in ('confermato', 'attesa') and reminder_sent_at is null
  loop
    select split_part(name, ' ', 1) into kid_name from public.kids where id = s.booking_kid_id;
    perform private.notify_family(s.booking_kid_id, 'promemoria', 'Promemoria colloquio',
      'Dopodomani, ' || private.it_day(s.date) || ' alle ' || s.time || ', colloquio'
        || coalesce(' con ' || s.teacher_name, ' con la maestra') || ' per ' || coalesce(kid_name, 'vostro figlio') || '.'
        || case when s.booking_status = 'attesa' then ' La maestra non ha ancora confermato.' else '' end, s.id);
    update public.meeting_slots set reminder_sent_at = now() where id = s.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function private.send_meeting_reminders() from public, anon, authenticated;

select cron.schedule('nestapp-promemoria-colloqui', '0 17 * * *', $$ select private.send_meeting_reminders() $$);

-- Assegnare / spostare / liberare dall'Agenda: stessa logica di 20261206000011, avviso via notify_family.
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
  perform private.notify_family(p_kid, case when f.id is not null then 'spostato' else 'fissato' end, t, b, s.id);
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
    perform private.notify_family(s.booking_kid_id, 'annullato', 'Colloquio annullato',
      'La scuola ha annullato il colloquio di ' || coalesce(split_part(kid_name, ' ', 1), 'vostro figlio') || ' di '
        || private.it_day(s.date) || ' alle ' || s.time || '. Potete sceglierne un altro in NestApp.', s.id);
  end if;
end $$;

