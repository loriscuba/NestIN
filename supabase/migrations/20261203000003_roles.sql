-- Ruoli del personale: Amministratore (admin) e Insegnante (teacher).
-- Admin: tutto, compresi fatturazione, listino, dati di pagamento e gestione utenti.
-- Insegnante: solo l'anagrafica operativa dei bambini (niente intestatari, fatture, corsi a pagamento).
-- Gli utenti si creano/modificano/disattivano solo dalla funzione "admin-users" (chiave di servizio lato server).

alter table public.staff
  add column email text,
  add column name text not null default '',
  add column role text not null default 'teacher' check (role in ('admin', 'teacher')),
  add column active boolean not null default true,
  add column updated_at timestamptz not null default now();

-- Chi era già "staff" era il gestore: diventa Amministratore.
update public.staff set role = 'admin';

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and role = 'admin' and active);
$$;

-- is_staff = personale attivo di qualsiasi ruolo
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and active);
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Dati amministrativi: solo Amministratore (le policy del "gestore" passano all'Amministratore).
alter policy "families: gestore" on public.families using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "families: gestore" on public.families rename to "families: amministratore";

alter policy "courses: gestore" on public.courses using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "courses: gestore" on public.courses rename to "courses: amministratore";

alter policy "enrollments: gestore" on public.enrollments using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "enrollments: gestore" on public.enrollments rename to "enrollments: amministratore";

alter policy "invoices: gestore" on public.invoices using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "invoices: gestore" on public.invoices rename to "invoices: amministratore";

alter policy "school_settings: scrive il gestore" on public.school_settings with check ((select private.is_admin()));
alter policy "school_settings: scrive il gestore" on public.school_settings rename to "school_settings: scrive l'amministratore";
alter policy "school_settings: modifica il gestore" on public.school_settings using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "school_settings: modifica il gestore" on public.school_settings rename to "school_settings: modifica l'amministratore";

-- Bambini: l'Amministratore gestisce, l'Insegnante legge (presenze, diario, allergie, deleghe).
alter policy "kids: gestore" on public.kids using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "kids: gestore" on public.kids rename to "kids: amministratore";
create policy "kids: insegnanti leggono" on public.kids
  for select to authenticated using ((select private.is_staff()));

-- Elenco utenti: ognuno vede la propria riga, l'Amministratore tutte. Nessuna scrittura diretta.
create policy "staff: amministratore vede tutti" on public.staff
  for select to authenticated using ((select private.is_admin()));
