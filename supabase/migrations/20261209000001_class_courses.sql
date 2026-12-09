-- Corsi collegati alla classe (Impostazioni → "Come si collegano i corsi").
-- school_prefs.course_link: 'kid' (predefinito, come prima: corsi spuntati bambino per bambino)
-- oppure 'class' (il corso si assegna alla classe e vale per tutti i suoi bambini).
-- Le iscrizioni per bambino (enrollments) restano salvate: tornando a 'kid' si ritrovano.

alter table public.school_prefs
  add column if not exists course_link text not null default 'kid'
  check (course_link in ('kid', 'class'));

create table if not exists public.class_courses (
  class_id integer not null references public.classes (id) on delete cascade,
  course_id integer not null references public.courses (id) on delete cascade,
  primary key (class_id, course_id)
);
create index if not exists class_courses_course_id_idx on public.class_courses (course_id);
alter table public.class_courses enable row level security;

-- Solo identificativi (niente prezzi): il personale li legge tutti, anche l'Insegnante,
-- così vede i corsi dei bambini della classe come con staff_enrollments.
create policy "class_courses: il personale legge" on public.class_courses
  for select to authenticated using ((select private.is_staff()));
-- Scrive chi può gestire corsi o fatturazione (stesse regole di enrollments).
create policy "class_courses: gestione corsi" on public.class_courses
  for all to authenticated
  using ((select private.can_any(array['corsi', 'fatturazione'])))
  with check ((select private.can_any(array['corsi', 'fatturazione'])));

grant select, insert, update, delete on public.class_courses to authenticated;
alter publication supabase_realtime add table public.class_courses;
