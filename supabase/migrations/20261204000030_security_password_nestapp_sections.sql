-- Sicurezza verso la produzione (decisioni di Loris del 4 dicembre 2026).
--
-- 1. Cambio obbligatorio della password provvisoria.
--    staff.must_change_password = true quando l'Amministratore crea l'utente o gli rigenera la password
--    (funzione admin-users). Finché resta true l'utente non vede né modifica nessun dato: is_staff,
--    is_admin, is_superuser e can() restituiscono false. Si azzera da solo quando l'utente cambia la
--    propria password (trigger su auth.users).
--
-- 2. Sezioni di NestApp scelte dall'Amministratore (tabella nestapp_sections). Una sezione nascosta
--    sparisce dall'app e anche i suoi dati diventano illeggibili per le famiglie (regole RLS).
--    Alla partenza è visibile solo Colloqui.

-- 1. Password provvisoria ---------------------------------------------------------------------
alter table public.staff add column if not exists must_change_password boolean not null default false;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and active and not must_change_password);
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and role = 'admin' and active and not must_change_password);
$$;

create or replace function private.is_superuser() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and is_superuser and active and not must_change_password);
$$;

create or replace function private.can(p_section text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.module_on(p_section) and exists (
    select 1 from public.staff s
    join public.role_permissions p on p.role = s.role and p.section = p_section and p.allowed
    where s.user_id = (select auth.uid()) and s.active and not s.must_change_password
  );
$$;

-- L'utente ha cambiato la propria password → non è più provvisoria.
-- (admin-users, quando rigenera una password, rimette il flag a true subito dopo.)
create or replace function private.password_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.staff set must_change_password = false, updated_at = now()
      where user_id = new.id and must_change_password;
  end if;
  return new;
end $$;
revoke execute on function private.password_changed() from public, anon, authenticated;

create trigger on_password_changed after update of encrypted_password on auth.users
  for each row execute function private.password_changed();

-- Gli account già creati hanno ancora la password provvisoria: al prossimo accesso va cambiata.
update public.staff set must_change_password = true;

-- 2. Sezioni di NestApp ------------------------------------------------------------------------
create table if not exists public.nestapp_sections (
  key text primary key check (key in ('colloqui', 'oggi', 'menu', 'avvisi', 'rette')),
  visible boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
alter table public.nestapp_sections enable row level security;
insert into public.nestapp_sections (key, visible) values
  ('colloqui', true), ('oggi', false), ('menu', false), ('avvisi', false), ('rette', false)
on conflict do nothing;

create policy "nestapp_sections: lettura per chi ha fatto login" on public.nestapp_sections
  for select to authenticated using (true);
create policy "nestapp_sections: modifica l'amministratore" on public.nestapp_sections
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Modulo collegato a ogni sezione di NestApp: se il superuser spegne il modulo, la sezione sparisce comunque.
create or replace function private.family_section(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select visible from public.nestapp_sections where key = p_key), false)
    and private.module_on(case p_key when 'oggi' then 'diario' when 'menu' then 'pasti'
                                     when 'avvisi' then 'comunicazioni' else p_key end);
$$;
revoke execute on function private.family_section(text) from public, anon;
grant execute on function private.family_section(text) to authenticated;

alter publication supabase_realtime add table public.nestapp_sections;

-- Regole delle famiglie: oltre ai propri figli serve la sezione visibile in NestApp.
alter policy "diary_entries: la famiglia vede i propri figli" on public.diary_entries
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('oggi')));
alter policy "diary_flags: la famiglia vede i propri figli" on public.diary_flags
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('oggi')));
alter policy "attendance: la famiglia vede i propri figli" on public.attendance
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('oggi')));
alter policy "family_absences: la famiglia gestisce le proprie" on public.family_absences
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('oggi')))
  with check (kid_id in (select private.my_kid_ids()) and (select private.family_section('oggi')));
alter policy "notices: la famiglia vede quelle per i propri figli" on public.notices
  using ((select private.family_section('avvisi')) and (target = 'Tutti' or exists (
    select 1 from public.kids k where k.id in (select private.my_kid_ids()) and initcap(k.sec) = notices.target)));
alter policy "notice_replies: la famiglia le proprie" on public.notice_replies
  using (family_id in (select private.my_family_ids()) and (select private.family_section('avvisi')))
  with check (family_id in (select private.my_family_ids()) and (select private.family_section('avvisi')));
alter policy "fee_status: la famiglia vede i propri figli" on public.fee_status
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('rette')));
alter policy "fee_status: la famiglia paga" on public.fee_status
  using (kid_id in (select private.my_kid_ids()) and (select private.family_section('rette')))
  with check (kid_id in (select private.my_kid_ids()) and status = 'paid' and (select private.family_section('rette')));
alter policy "invoices: le proprie" on public.invoices
  using (family_id in (select private.my_family_ids()) and (select private.family_section('rette')));
alter policy "meeting_slots: la famiglia vede i propri" on public.meeting_slots
  using ((select private.family_section('colloqui')) and (
    booking_kid_id in (select private.my_kid_ids())
    or exists (select 1 from private.my_kid_ids() k(id) where private.slot_visible_to(meeting_slots.*, k.id))));

-- Prenotare e annullare passa da queste funzioni: anche qui serve la sezione Colloqui visibile.
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  if not private.family_section('colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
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
create or replace function public.cancel_meeting(p_slot bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  if not private.family_section('colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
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

