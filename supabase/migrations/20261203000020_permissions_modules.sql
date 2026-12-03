-- Permessi per ruolo configurabili dall'Amministratore, moduli attivabili solo dal superuser,
-- e tabelle per i dati che prima restavano nel browser (presenze, diario, pasti, rette,
-- comunicazioni, economico, preferenze dell'utente).
--
-- Regole:
-- - role_permissions: quali sezioni vede ciascun ruolo del personale (admin/teacher). La legge tutto
--   il personale, la modifica solo l'Amministratore. Utenti, Permessi e Moduli non sono configurabili.
-- - app_modules: modulo spento = sezione sparita per tutti, Amministratori compresi.
--   Lo legge chiunque abbia fatto login, lo modifica SOLO il superuser.
-- - staff.is_superuser: lo può cambiare solo il database (SQL da console), mai l'app né la funzione
--   admin-users, nemmeno con la chiave di servizio (trigger guard_superuser).
-- - private.can(sezione): modulo acceso + ruolo dell'utente abilitato alla sezione. Le policy delle
--   tabelle di ogni sezione usano questa funzione.

-- Superuser -----------------------------------------------------------------------------------
alter table public.staff add column if not exists is_superuser boolean not null default false;

create or replace function private.guard_superuser() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('postgres', 'supabase_admin') then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' and new.is_superuser then
    raise exception 'Il superuser si imposta solo dal database.';
  end if;
  if tg_op = 'UPDATE' then
    if new.is_superuser is distinct from old.is_superuser then
      raise exception 'Il superuser si imposta solo dal database.';
    end if;
    if old.is_superuser and (new.active is distinct from old.active or new.role is distinct from old.role) then
      raise exception 'Il superuser non può essere disattivato né cambiare ruolo.';
    end if;
  end if;
  if tg_op = 'DELETE' and old.is_superuser then
    raise exception 'Il superuser non può essere eliminato.';
  end if;
  return coalesce(new, old);
end $$;

create trigger staff_guard_superuser before insert or update or delete on public.staff
  for each row execute function private.guard_superuser();

update public.staff set is_superuser = true where username = 'lorisc';

create or replace function private.is_superuser() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and is_superuser and active);
$$;

-- Moduli -------------------------------------------------------------------------------------
create table if not exists public.app_modules (
  key text primary key,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
alter table public.app_modules enable row level security;
insert into public.app_modules (key) values
  ('presenze'), ('diario'), ('bambini'), ('comunicazioni'), ('agenda'), ('colloqui'), ('pasti'),
  ('rette'), ('corsi'), ('fatturazione'), ('economico'), ('classi'), ('impostazioni')
on conflict do nothing;

create policy "app_modules: lettura per chi ha fatto login" on public.app_modules
  for select to authenticated using (true);
create policy "app_modules: modifica solo il superuser" on public.app_modules
  for update to authenticated using ((select private.is_superuser())) with check ((select private.is_superuser()));

create or replace function private.module_on(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from public.app_modules where key = p_key), true);
$$;

-- Permessi per ruolo -------------------------------------------------------------------------
create table if not exists public.role_permissions (
  role text not null check (role in ('admin', 'teacher')),
  section text not null check (section not in ('utenti', 'permessi', 'moduli')),
  allowed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (role, section)
);
alter table public.role_permissions enable row level security;

insert into public.role_permissions (role, section, allowed)
select r, s, r = 'admin' or s in ('panoramica', 'presenze', 'diario', 'bambini', 'comunicazioni', 'agenda', 'colloqui')
from unnest(array['admin', 'teacher']) r,
     unnest(array['panoramica', 'presenze', 'diario', 'bambini', 'comunicazioni', 'agenda', 'colloqui', 'pasti',
                  'rette', 'corsi', 'fatturazione', 'economico', 'classi', 'impostazioni']) s
on conflict do nothing;

create policy "role_permissions: il personale legge" on public.role_permissions
  for select to authenticated using ((select private.is_staff()));
create policy "role_permissions: modifica l'amministratore" on public.role_permissions
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- L'utente collegato può usare questa sezione? (modulo acceso + ruolo abilitato)
create or replace function private.can(p_section text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.module_on(p_section) and exists (
    select 1 from public.staff s
    join public.role_permissions p on p.role = s.role and p.section = p_section and p.allowed
    where s.user_id = (select auth.uid()) and s.active
  );
$$;

create or replace function private.can_any(p_sections text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from unnest(p_sections) x where private.can(x));
$$;

revoke execute on function private.is_superuser(), private.module_on(text), private.can(text), private.can_any(text[]) from public, anon;
grant execute on function private.is_superuser(), private.module_on(text), private.can(text), private.can_any(text[]) to authenticated;

-- Dati delle sezioni (prima solo nel browser) --------------------------------------------------

-- Presenze del giorno
create table if not exists public.attendance (
  kid_id integer not null references public.kids on delete cascade,
  day date not null default private.today_rome(),
  present boolean not null default false,
  ingresso text not null default '—',
  updated_at timestamptz not null default now(),
  primary key (kid_id, day)
);
alter table public.attendance enable row level security;
create policy "attendance: il personale legge" on public.attendance
  for select to authenticated using ((select private.is_staff()));
create policy "attendance: chi ha Presenze scrive" on public.attendance
  for all to authenticated using ((select private.can('presenze'))) with check ((select private.can('presenze')));
create policy "attendance: la famiglia vede i propri figli" on public.attendance
  for select to authenticated using (kid_id in (select private.my_kid_ids()));

-- Diario: annotazioni e spunte del giorno
create table if not exists public.diary_entries (
  id bigint generated always as identity primary key,
  kid_id integer not null references public.kids on delete cascade,
  day date not null default private.today_rome(),
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  text text not null check (length(text) between 1 and 2000),
  author uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists diary_entries_kid_day_idx on public.diary_entries (kid_id, day);
alter table public.diary_entries enable row level security;
create policy "diary_entries: chi ha Diario" on public.diary_entries
  for all to authenticated using ((select private.can('diario'))) with check ((select private.can('diario')));
create policy "diary_entries: la famiglia vede i propri figli" on public.diary_entries
  for select to authenticated using (kid_id in (select private.my_kid_ids()));

create table if not exists public.diary_flags (
  kid_id integer not null references public.kids on delete cascade,
  day date not null default private.today_rome(),
  cacca boolean not null default false,
  nanna boolean not null default false,
  primary key (kid_id, day)
);
alter table public.diary_flags enable row level security;
create policy "diary_flags: chi ha Diario" on public.diary_flags
  for all to authenticated using ((select private.can('diario'))) with check ((select private.can('diario')));
create policy "diary_flags: la famiglia vede i propri figli" on public.diary_flags
  for select to authenticated using (kid_id in (select private.my_kid_ids()));

-- Pasti: bambini assenti nel giorno per cui si prepara la cucina
create table if not exists public.meal_absences (
  kid_id integer not null references public.kids on delete cascade,
  day date not null,
  primary key (kid_id, day)
);
alter table public.meal_absences enable row level security;
create policy "meal_absences: il personale legge" on public.meal_absences
  for select to authenticated using ((select private.is_staff()));
create policy "meal_absences: chi ha Pasti scrive" on public.meal_absences
  for all to authenticated using ((select private.can('pasti'))) with check ((select private.can('pasti')));

-- Assenze segnalate dai genitori in NestApp
create table if not exists public.family_absences (
  id bigint generated always as identity primary key,
  kid_id integer not null references public.kids on delete cascade,
  day text not null check (length(day) between 1 and 40),
  reason text not null default '' check (length(reason) <= 300),
  created_at timestamptz not null default now()
);
alter table public.family_absences enable row level security;
create policy "family_absences: il personale legge" on public.family_absences
  for select to authenticated using ((select private.is_staff()));
create policy "family_absences: la famiglia gestisce le proprie" on public.family_absences
  for all to authenticated using (kid_id in (select private.my_kid_ids())) with check (kid_id in (select private.my_kid_ids()));

-- Rette: stato del pagamento e promemoria
create table if not exists public.fee_status (
  kid_id integer primary key references public.kids on delete cascade,
  status text not null default 'wait' check (status in ('paid', 'wait', 'late')),
  reminded boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.fee_status enable row level security;
create policy "fee_status: il personale con Rette o Panoramica legge" on public.fee_status
  for select to authenticated using ((select private.can_any(array['rette', 'panoramica', 'bambini'])));
create policy "fee_status: chi ha Rette scrive" on public.fee_status
  for all to authenticated using ((select private.can('rette'))) with check ((select private.can('rette')));
create policy "fee_status: la famiglia vede i propri figli" on public.fee_status
  for select to authenticated using (kid_id in (select private.my_kid_ids()));
create policy "fee_status: la famiglia paga" on public.fee_status
  for update to authenticated using (kid_id in (select private.my_kid_ids())) with check (kid_id in (select private.my_kid_ids()) and status = 'paid');

-- Comunicazioni alle famiglie
create table if not exists public.notices (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 1 and 200),
  body text not null check (length(body) <= 5000),
  target text not null check (target in ('Tutti', 'Farm', 'Jungle', 'Ocean')),
  action text,
  done_label text,
  date_label text not null default '',
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.notices enable row level security;
create policy "notices: il personale legge" on public.notices
  for select to authenticated using ((select private.is_staff()));
create policy "notices: chi ha Comunicazioni scrive" on public.notices
  for all to authenticated using ((select private.can('comunicazioni'))) with check ((select private.can('comunicazioni')));
create policy "notices: la famiglia vede quelle per i propri figli" on public.notices
  for select to authenticated using (
    target = 'Tutti' or exists (select 1 from public.kids k where k.id in (select private.my_kid_ids()) and initcap(k.sec) = notices.target)
  );

-- Risposte delle famiglie agli avvisi (es. "Autorizzo")
create table if not exists public.notice_replies (
  notice_id bigint not null references public.notices on delete cascade,
  family_id bigint not null references public.families on delete cascade,
  created_at timestamptz not null default now(),
  primary key (notice_id, family_id)
);
alter table public.notice_replies enable row level security;
create policy "notice_replies: il personale legge" on public.notice_replies
  for select to authenticated using ((select private.is_staff()));
create policy "notice_replies: la famiglia le proprie" on public.notice_replies
  for all to authenticated using (family_id in (select private.my_family_ids())) with check (family_id in (select private.my_family_ids()));

-- Valori della scuola usati dalle sezioni (costo pasto, costi mensili, attestazioni generate)
create table if not exists public.app_settings (
  key text primary key,
  section text not null,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy "app_settings: il personale legge" on public.app_settings
  for select to authenticated using ((select private.is_staff()));
create policy "app_settings: chi ha la sezione scrive" on public.app_settings
  for all to authenticated using ((select private.can(section))) with check ((select private.can(section)));
insert into public.app_settings (key, section, value) values
  ('meal_cost', 'pasti', '"4,50"'),
  ('costs', 'economico', '{"personale": "3600", "cucina": "900", "altri": "800"}'),
  ('attestazioni', 'rette', 'false')
on conflict do nothing;

-- Preferenze del singolo utente (menu aperto/chiuso, promemoria notifiche…)
create table if not exists public.user_prefs (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_prefs enable row level security;
create policy "user_prefs: le proprie" on public.user_prefs
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Dati iniziali di esempio (stessi della demo)
insert into public.fee_status (kid_id, status)
select k.id, v.status from (values
  (1, 'wait'), (2, 'wait'), (3, 'paid'), (4, 'wait'), (5, 'paid'), (6, 'late'), (7, 'paid'), (8, 'paid'),
  (9, 'wait'), (10, 'paid'), (11, 'paid'), (12, 'wait'), (13, 'paid'), (14, 'late'), (15, 'paid')
) v(kid_id, status) join public.kids k on k.id = v.kid_id
on conflict do nothing;

insert into public.notices (title, target, date_label, body, action, done_label)
select * from (values
  ('Colloqui di ottobre', 'Tutti', '1 ott', 'Sono aperte le prenotazioni per i colloqui con le insegnanti. Scegli lo slot dall''app: ti arriverà una conferma.', 'Prenota uno slot', 'Slot prenotato'),
  ('Giornata al maneggio', 'Tutti', '29 set', 'I bambini passeranno una giornata al maneggio a conoscere i cavalli. Serve il modulo di autorizzazione firmato entro il 9 ottobre.', 'Autorizzo la partecipazione', 'Autorizzazione inviata'),
  ('Laboratorio di cucina', 'Ocean', '25 set', 'Mercoledì prepariamo i biscotti: portate un grembiulino da casa.', null, null),
  ('Retta di ottobre', 'Tutti', '24 set', 'La retta di ottobre scade il 10 ottobre. Trovi importo e avviso di pagamento nella sezione Rette.', null, null)
) v(title, target, date_label, body, action, done_label)
where not exists (select 1 from public.notices);

alter publication supabase_realtime add table
  public.app_modules, public.role_permissions, public.attendance, public.diary_entries, public.diary_flags,
  public.meal_absences, public.family_absences, public.fee_status, public.notices, public.app_settings;
