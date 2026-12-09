-- Presenze legate anche alla classe (richiesta di Loris, 2026-12-09).
-- Una presenza resta "bambino + giorno" (chiave primaria invariata, dati esistenti intatti);
-- in più si ricorda in quale classe era il bambino quel giorno, per il report per classe
-- anche se in futuro cambia classe.

alter table public.attendance
  add column if not exists class_id integer references public.classes(id) on delete set null;
create index if not exists attendance_day_idx on public.attendance (day);
create index if not exists attendance_class_day_idx on public.attendance (class_id, day);

-- Righe già presenti: la classe attuale del bambino.
update public.attendance a set class_id = ck.class_id
  from public.class_kids ck
  where ck.kid_id = a.kid_id and a.class_id is null;

-- Se l'app non manda la classe (es. pagina Presenze per sezione), la ricava il database.
create or replace function private.attendance_fill_class()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.class_id is null then
    select ck.class_id into new.class_id from public.class_kids ck where ck.kid_id = new.kid_id limit 1;
  end if;
  return new;
end;
$$;

create trigger attendance_fill_class
  before insert or update on public.attendance
  for each row execute function private.attendance_fill_class();

-- Chi vede/scrive quali presenze: l'Amministratore tutte, l'Insegnante solo i bambini
-- delle sue classi (o a lei collegati). Le famiglie non sono personale: per loro vale la
-- regola già esistente "la famiglia vede i propri figli".
create or replace function private.attendance_in_scope(p_kid integer, p_class integer)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select private.is_admin()
    or not private.is_staff()
    or private.teacher_has_kid((select auth.uid()), p_kid)
    or exists (
      select 1 from public.teacher_links tl
      where tl.teacher_id = (select auth.uid()) and tl.class_id = p_class
    );
$$;

-- Regole RESTRITTIVE: si sommano (in AND) a quelle esistenti, che restano invariate
-- (personale legge, chi ha Presenze scrive, famiglia vede i propri figli).
create policy "attendance: maestra solo i suoi bambini (lettura)" on public.attendance
  as restrictive for select to authenticated
  using ((select private.attendance_in_scope(kid_id, class_id)));
create policy "attendance: maestra solo i suoi bambini (inserimento)" on public.attendance
  as restrictive for insert to authenticated
  with check ((select private.attendance_in_scope(kid_id, class_id)));
create policy "attendance: maestra solo i suoi bambini (modifica)" on public.attendance
  as restrictive for update to authenticated
  using ((select private.attendance_in_scope(kid_id, class_id)))
  with check ((select private.attendance_in_scope(kid_id, class_id)));
create policy "attendance: maestra solo i suoi bambini (cancellazione)" on public.attendance
  as restrictive for delete to authenticated
  using ((select private.attendance_in_scope(kid_id, class_id)));
