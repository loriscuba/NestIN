-- La riga unica di school_prefs non esisteva e c'era solo la regola di UPDATE:
-- l'upsert dell'Amministratore (Impostazioni → organizzazione / maestre) veniva rifiutato (403 RLS).
insert into public.school_prefs (id) values (1) on conflict (id) do nothing;
create policy "school_prefs: crea l'amministratore" on public.school_prefs
  for insert to authenticated
  with check (id = 1 and (select private.can('impostazioni'::text)));
