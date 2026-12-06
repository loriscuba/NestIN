-- Orario dei corsi: giorni della settimana, orario, a chi è rivolto e chi lo tiene.
-- Servono alla Panoramica ("I corsi di oggi"). Le regole RLS dei corsi restano quelle di prima
-- (legge chi ha Corsi o Fatturazione, scrive chi ha Corsi).
--
-- days: giorni ISO, 1 = lunedì … 7 = domenica. sec/class_id vuoti = corso per tutti.

alter table public.courses
  add column if not exists days smallint[] not null default '{}',
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists sec text,
  add column if not exists class_id integer references public.classes on delete set null,
  add column if not exists teacher text not null default '';

alter table public.courses drop constraint if exists courses_days_check;
alter table public.courses add constraint courses_days_check check (days <@ array[1,2,3,4,5,6,7]::smallint[]);
