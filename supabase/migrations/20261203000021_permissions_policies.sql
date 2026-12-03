-- Le policy esistenti dell'Amministratore passano ai permessi per sezione (private.can):
-- chi ha la sezione abilitata per il proprio ruolo (e il modulo acceso) legge e scrive quei dati.
-- L'anagrafica (bambini, famiglie) resta all'Amministratore, più chi ha Fatturazione (import XML).

alter policy "courses: amministratore" on public.courses
  using ((select private.can_any(array['corsi', 'fatturazione']))) with check ((select private.can('corsi')));
alter policy "enrollments: amministratore" on public.enrollments
  using ((select private.can_any(array['corsi', 'fatturazione']))) with check ((select private.can_any(array['corsi', 'fatturazione'])));
alter policy "invoices: amministratore" on public.invoices
  using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));
alter policy "families: amministratore" on public.families
  using ((select private.is_admin() or private.can('fatturazione'))) with check ((select private.is_admin() or private.can('fatturazione')));
alter policy "kids: amministratore" on public.kids
  using ((select private.is_admin() or private.can('fatturazione'))) with check ((select private.is_admin() or private.can('fatturazione')));
alter policy "school_settings: scrive l'amministratore" on public.school_settings
  with check ((select private.can('fatturazione')));
alter policy "school_settings: modifica l'amministratore" on public.school_settings
  using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));

alter policy "classes: amministratore" on public.classes
  using ((select private.can('classi'))) with check ((select private.can('classi')));
alter policy "class_kids: amministratore" on public.class_kids
  using ((select private.can('classi'))) with check ((select private.can('classi')));
alter policy "teacher_links: amministratore" on public.teacher_links
  using ((select private.can('classi'))) with check ((select private.can('classi')));
alter policy "school_prefs: modifica l'amministratore" on public.school_prefs
  using ((select private.can('impostazioni'))) with check ((select private.can('impostazioni')));

alter policy "meeting_slots: personale" on public.meeting_slots
  using ((select private.can_any(array['colloqui', 'agenda']))) with check ((select private.can_any(array['colloqui', 'agenda'])));
