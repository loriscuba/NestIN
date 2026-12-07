-- Agenda settimanale delle classi: giorno e orario come campi veri sulle classi.
--
-- - classes.day (1 = lunedì … 7 = domenica), start_time, end_time.
-- - Popolati per le classi esistenti dal nome ("Sezione · Livello · Mar 16:20-17:40").
-- - Un trigger li ricava dal nome anche quando una classe viene creata o rinominata,
--   così la pagina Classi non deve cambiare: basta scrivere giorno e orario nel nome.
-- - Nuova sezione 'settimana' (Agenda settimanale): modulo, visibilità e permessi per ruolo
--   come le altre. All'inizio la vedono Amministratore e Insegnante (solo lettura).

begin;

alter table public.classes
  add column if not exists day smallint check (day between 1 and 7),
  add column if not exists start_time time,
  add column if not exists end_time time;

create or replace function private.class_schedule_from_name() returns trigger
language plpgsql set search_path = '' as $$
declare
  m text[];
begin
  m := regexp_match(new.name, '(?:^|[\s·])(lun|mar|mer|gio|ven|sab|dom)[a-zì]*\.?\s+(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})', 'i');
  if m is not null then
    new.day := array_position(array['lun','mar','mer','gio','ven','sab','dom'], lower(m[1]));
    new.start_time := make_time(m[2]::int, m[3]::int, 0);
    new.end_time := make_time(m[4]::int, m[5]::int, 0);
  end if;
  return new;
end $$;

drop trigger if exists classes_schedule_from_name on public.classes;
create trigger classes_schedule_from_name
  before insert or update of name on public.classes
  for each row execute function private.class_schedule_from_name();

-- Classi già presenti: il trigger ricalcola giorno e orario dal nome.
update public.classes set name = name where day is null;

insert into public.app_modules (key) values ('settimana') on conflict do nothing;
insert into public.section_visibility (app, key, visible) values ('nestin', 'settimana', true) on conflict do nothing;
insert into public.role_permissions (role, section, allowed) values
  ('admin', 'settimana', true),
  ('teacher', 'settimana', true)
on conflict do nothing;

commit;
