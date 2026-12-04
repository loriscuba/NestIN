-- Sezioni visibili, scelte dall'Amministratore (pagina "Sezioni" di NestIN).
--
-- Livelli, dal più forte:
-- 1. app_modules (solo superuser): modulo spento = sparito per tutti.
-- 2. section_visibility (Amministratore): sezione nascosta = sparita per TUTTI i ruoli, sia nel
--    gestionale NestIN sia nell'app famiglie NestApp. Non è raggiungibile né dal menu né
--    dall'indirizzo, e le regole RLS non lasciano leggere né scrivere i suoi dati.
-- 3. role_permissions (Amministratore): quali sezioni visibili vede ciascun ruolo del personale.
--
-- Configurazione di partenza (lancio di dicembre 2026): solo la prenotazione dei colloqui.
-- In NestIN restano visibili Colloqui e Agenda più le sezioni che servono a prepararli
-- (Bambini per i codici famiglia, Classi per le maestre, Impostazioni). In NestApp solo Colloqui.

create table if not exists public.section_visibility (
  app text not null check (app in ('nestin', 'nestapp')),
  key text not null,
  visible boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null,
  primary key (app, key)
);
alter table public.section_visibility enable row level security;

insert into public.section_visibility (app, key, visible) values
  ('nestin', 'panoramica', false),
  ('nestin', 'presenze', false),
  ('nestin', 'diario', false),
  ('nestin', 'bambini', true),
  ('nestin', 'comunicazioni', false),
  ('nestin', 'agenda', true),
  ('nestin', 'colloqui', true),
  ('nestin', 'pasti', false),
  ('nestin', 'rette', false),
  ('nestin', 'corsi', false),
  ('nestin', 'fatturazione', false),
  ('nestin', 'economico', false),
  ('nestin', 'classi', true),
  ('nestin', 'impostazioni', true),
  ('nestapp', 'colloqui', true),
  ('nestapp', 'oggi', false),
  ('nestapp', 'menu', false),
  ('nestapp', 'avvisi', false),
  ('nestapp', 'rette', false)
on conflict do nothing;

create policy "section_visibility: lettura per chi ha fatto login" on public.section_visibility
  for select to authenticated using (true);
create policy "section_visibility: modifica l'amministratore" on public.section_visibility
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- La sezione è visibile? (senza riga = visibile)
create or replace function private.visible(p_app text, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select visible from public.section_visibility where app = p_app and key = p_key), true);
$$;
revoke execute on function private.visible(text, text) from public, anon;
grant execute on function private.visible(text, text) to authenticated;

-- private.can: modulo acceso + sezione visibile + ruolo abilitato
create or replace function private.can(p_section text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.module_on(p_section) and private.visible('nestin', p_section) and exists (
    select 1 from public.staff s
    join public.role_permissions p on p.role = s.role and p.section = p_section and p.allowed
    where s.user_id = (select auth.uid()) and s.active and not s.must_change_password
  );
$$;

alter publication supabase_realtime add table public.section_visibility;

-- Le regole delle famiglie seguono le sezioni di NestApp (oggi, avvisi, rette, colloqui).
-- (Applicate con ALTER POLICY: non tolgono nulla, aggiungono la condizione di visibilità.)
alter policy "attendance: la famiglia vede i propri figli" on public.attendance
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'oggi')));
alter policy "diary_entries: la famiglia vede i propri figli" on public.diary_entries
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'oggi')));
alter policy "diary_flags: la famiglia vede i propri figli" on public.diary_flags
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'oggi')));
alter policy "family_absences: la famiglia gestisce le proprie" on public.family_absences
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'oggi')))
  with check (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'oggi')));
alter policy "notices: la famiglia vede quelle per i propri figli" on public.notices
  using ((select private.visible('nestapp', 'avvisi')) and (target = 'Tutti' or exists (
    select 1 from public.kids k where k.id in (select private.my_kid_ids()) and initcap(k.sec) = notices.target)));
alter policy "notice_replies: la famiglia le proprie" on public.notice_replies
  using (family_id in (select private.my_family_ids()) and (select private.visible('nestapp', 'avvisi')))
  with check (family_id in (select private.my_family_ids()) and (select private.visible('nestapp', 'avvisi')));
alter policy "fee_status: la famiglia vede i propri figli" on public.fee_status
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'rette')));
alter policy "fee_status: la famiglia paga" on public.fee_status
  using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'rette')))
  with check (kid_id in (select private.my_kid_ids()) and status = 'paid' and (select private.visible('nestapp', 'rette')));
alter policy "invoices: le proprie" on public.invoices
  using (family_id in (select private.my_family_ids()) and (select private.visible('nestapp', 'rette')));
alter policy "meeting_slots: la famiglia vede i propri" on public.meeting_slots
  using ((select private.visible('nestapp', 'colloqui')) and (
    booking_kid_id in (select private.my_kid_ids())
    or exists (select 1 from private.my_kid_ids() k(id) where private.slot_visible_to(meeting_slots.*, k.id))));

-- Prenotare e annullare passa da queste funzioni: anche qui serve la sezione Colloqui visibile.
create or replace function public.book_meeting(p_slot bigint, p_kid integer, p_note text default null, p_from bigint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.meeting_slots;
begin
  if not private.visible('nestapp', 'colloqui') then raise exception 'Sezione Colloqui non attiva'; end if;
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
end $$;
