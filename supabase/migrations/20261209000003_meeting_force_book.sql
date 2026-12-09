-- Prenotazione forzata di uno slot colloquio (richiesta di Loris, 2026-12-09).
-- Caso tipico: una mamma vuole due colloqui per i suoi figli (fratelli con maestre diverse, o un bambino
-- che ha già un colloquio con quella maestra, o uno slot di un'altra classe/maestra).
-- Solo l'Amministratore, con admin_force_book_meeting: salta le regole di book_meeting/assign_meeting
-- (un colloquio attivo per bambino per maestra, slot della classe/maestra del bambino, preavviso).
-- Restano: lo slot deve essere libero (non si toglie lo slot a un'altra famiglia) e non già passato.
-- La prenotazione è normale (confermata, avviso alla famiglia e alla maestra, si sposta/cancella come le altre)
-- ma porta il segno "forzata" con autore e ora (forced_by_name / forced_at) e resta nel registro meeting_force_log.
-- Le RLS per le famiglie non cambiano.

alter table public.meeting_slots
  add column if not exists forced_by uuid references auth.users on delete set null,
  add column if not exists forced_by_name text,
  add column if not exists forced_at timestamptz;

-- Il segno "forzata" lo mette solo la funzione qui sotto; si toglie da solo quando la prenotazione
-- cambia bambino o viene liberata (spostare giorno/orario con reschedule_meeting lo conserva).
create or replace function private.meeting_forced_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('nestin.force_book', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.forced_by := null; new.forced_by_name := null; new.forced_at := null;
  elsif new.booking_kid_id is distinct from old.booking_kid_id or new.booking_kid_id is null then
    new.forced_by := null; new.forced_by_name := null; new.forced_at := null;
  else
    new.forced_by := old.forced_by; new.forced_by_name := old.forced_by_name; new.forced_at := old.forced_at;
  end if;
  return new;
end $$;
revoke execute on function private.meeting_forced_guard() from public, anon, authenticated;
drop trigger if exists meeting_slots_forced_guard on public.meeting_slots;
create trigger meeting_slots_forced_guard before insert or update on public.meeting_slots
  for each row execute function private.meeting_forced_guard();

-- Registro: chi ha forzato cosa e quando (resta anche se poi il colloquio viene cancellato).
create table if not exists public.meeting_force_log (
  id bigint generated always as identity primary key,
  slot_id bigint references public.meeting_slots on delete set null,
  kid_id integer references public.kids on delete set null,
  kid_name text,
  slot_date date not null,
  slot_time text not null,
  teacher_name text,
  forced_by uuid references auth.users on delete set null,
  forced_by_name text,
  note text,
  created_at timestamptz not null default now()
);
alter table public.meeting_force_log enable row level security;
drop policy if exists "meeting_force_log: amministratore legge" on public.meeting_force_log;
create policy "meeting_force_log: amministratore legge" on public.meeting_force_log
  for select to authenticated using ((select private.is_admin()));

create or replace function public.admin_force_book_meeting(p_slot bigint, p_kid integer, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  me_name text;
  s public.meeting_slots;
  kid_name text;
  teachers uuid[];
  ids bigint[];
  b text;
begin
  if not private.is_admin() then raise exception 'Solo l''Amministratore può forzare una prenotazione'; end if;
  select name into kid_name from public.kids where id = p_kid;
  if kid_name is null then raise exception 'Bambino non trovato'; end if;
  select * into s from public.meeting_slots where id = p_slot for update;
  if not found then raise exception 'Orario non trovato'; end if;
  if s.date < private.today_rome() then raise exception 'Orario già passato'; end if;
  if s.booking_kid_id = p_kid and s.booking_status <> 'rifiutato' then raise exception '% ha già questo orario', kid_name; end if;
  if s.booking_kid_id is not null and s.booking_status <> 'rifiutato' then
    raise exception 'Orario già prenotato da un altro bambino: prima cancellalo o scegline un altro';
  end if;
  select coalesce(nullif(trim(name), ''), username, email) into me_name from public.staff where user_id = me;

  perform set_config('nestin.skip_status_push', '1', true);
  perform set_config('nestin.force_book', '1', true);
  update public.meeting_slots set booking_kid_id = p_kid, booking_status = 'confermato',
    booking_note = nullif(left(trim(p_note), 300), ''), booked_at = now(), reminder_sent_at = null,
    forced_by = me, forced_by_name = me_name, forced_at = now()
    where id = p_slot;
  perform set_config('nestin.force_book', '', true);
  perform set_config('nestin.skip_status_push', '', true);

  insert into public.meeting_force_log (slot_id, kid_id, kid_name, slot_date, slot_time, teacher_name, forced_by, forced_by_name, note)
    values (p_slot, p_kid, kid_name, s.date, s.time, s.teacher_name, me, me_name, nullif(left(trim(p_note), 300), ''));

  -- Famiglia: stesso avviso di un colloquio fissato dalla scuola.
  perform private.notify_family(p_kid, 'fissato', 'Colloquio fissato',
    'La scuola ha fissato il colloquio di ' || split_part(kid_name, ' ', 1) || coalesce(' con ' || s.teacher_name, '')
      || ': ' || private.it_day(s.date) || ' alle ' || s.time || '.', s.id);

  -- Maestra dello slot (o della classe/del bambino) e gli altri Amministratori: campanella + push.
  select array_agg(distinct x) into teachers from (
    select s.teacher_id x where s.teacher_id is not null
    union select tl.teacher_id from public.teacher_links tl
      where s.teacher_id is null and (tl.class_id = s.class_id or tl.kid_id = p_kid)
  ) q;
  b := kid_name || ': ' || private.it_day(s.date) || ' alle ' || s.time || coalesce(' con ' || s.teacher_name, '')
    || '. Prenotazione forzata da ' || coalesce(me_name, 'Amministratore') || ' (fuori dalle regole abituali).';
  with r as (
    select st.user_id from public.staff st
    where st.active and st.user_id <> me
      and (st.role = 'admin' or st.user_id = any (coalesce(teachers, '{}')))
      and private.staff_can(st.user_id, array['agenda', 'colloqui'])
  ), ins as (
    insert into public.staff_notifications (user_id, kind, slot_id, kid_id, title, body, link)
    select r.user_id, 'prenotazione', p_slot, p_kid, 'Colloquio aggiunto dalla scuola', b, '/agenda' from r
    returning id
  )
  select array_agg(id) into ids from ins;
  if ids is not null then
    perform private.call_push(jsonb_build_object('action', 'staff', 'ids', to_jsonb(ids)));
  end if;
end $$;
revoke execute on function public.admin_force_book_meeting(bigint, integer, text) from public, anon;
grant execute on function public.admin_force_book_meeting(bigint, integer, text) to authenticated;
