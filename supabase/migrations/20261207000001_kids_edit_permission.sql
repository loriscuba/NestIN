-- Inserire e modificare i bambini (anagrafica) con un permesso per ruolo configurabile.
--
-- - Nuovo permesso 'bambini_modifica' in role_permissions (pagina Permessi, sotto Bambini):
--   all'inizio solo l'Amministratore, l'Insegnante no.
-- - private.can_edit_kids() = sezione Bambini + permesso bambini_modifica (modulo acceso, sezione visibile).
-- - Le regole su kids non danno più scrittura a qualunque Amministratore: scrive chi ha il permesso
--   (o Fatturazione, per l'import delle fatture XML). Così il permesso vale anche nel database.
-- - kids.id prende un numero da sola (sequenza), niente più calcolo del massimo nel browser.

begin;

insert into public.role_permissions (role, section, allowed) values
  ('admin', 'bambini_modifica', true),
  ('teacher', 'bambini_modifica', false)
on conflict do nothing;

create or replace function private.can_edit_kids() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('bambini') and private.can('bambini_modifica');
$$;
revoke execute on function private.can_edit_kids() from public, anon;
grant execute on function private.can_edit_kids() to authenticated;

alter policy "kids: amministratore" on public.kids
  using ((select private.can('fatturazione') or private.can_edit_kids()))
  with check ((select private.can('fatturazione') or private.can_edit_kids()));

create sequence if not exists public.kids_id_seq owned by public.kids.id;
select setval('public.kids_id_seq', greatest((select coalesce(max(id), 0) from public.kids), 1000));
alter table public.kids alter column id set default nextval('public.kids_id_seq');
grant usage on sequence public.kids_id_seq to authenticated;

commit;
