-- La maestra vede i corsi dei bambini (solo nome, ore e orario, MAI i prezzi).
--
-- Prima: courses ed enrollments si leggono solo con la sezione 'corsi' o 'fatturazione'
-- (perché il listino ha i prezzi). L'Insegnante di solito non le ha, quindi nella scheda
-- bambino vedeva "Nessun corso" anche se il bambino era iscritto. Non c'entra la classe.
--
-- Ora: due funzioni in sola lettura per chi ha la sezione 'bambini' (o 'panoramica', per
-- "I corsi di oggi"). Restituiscono i corsi senza la colonna price e le iscrizioni.
-- Le tabelle restano chiuse come prima: scrivere corsi/iscrizioni resta a 'corsi'.

begin;

create or replace function public.staff_courses()
returns table (id integer, name text, hours numeric, descr text, days smallint[],
               start_time time, end_time time, sec text, class_id integer, teacher text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.hours, c.descr, c.days, c.start_time, c.end_time, c.sec, c.class_id, c.teacher
  from public.courses c
  where private.is_staff() and private.can_any(array['bambini', 'panoramica', 'corsi', 'fatturazione'])
  order by c.id;
$$;
revoke execute on function public.staff_courses() from public, anon;
grant execute on function public.staff_courses() to authenticated;

create or replace function public.staff_enrollments()
returns table (kid_id integer, course_id integer)
language sql stable security definer set search_path = '' as $$
  select e.kid_id, e.course_id
  from public.enrollments e
  where private.is_staff() and private.can_any(array['bambini', 'panoramica', 'corsi', 'fatturazione']);
$$;
revoke execute on function public.staff_enrollments() from public, anon;
grant execute on function public.staff_enrollments() to authenticated;

commit;
