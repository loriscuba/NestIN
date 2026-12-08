-- Il superuser (Loris) non compare nell'elenco del personale degli altri Amministratori.
-- Lo vede solo lui (anche tramite la policy "staff: vede sé stesso"). Le funzioni security definer
-- (task_people, autore delle comunicazioni, controlli di ruolo) non cambiano.
alter policy "staff: amministratore vede tutti" on public.staff
  using ((select private.is_admin()) and (not is_superuser or (select private.is_superuser())));
