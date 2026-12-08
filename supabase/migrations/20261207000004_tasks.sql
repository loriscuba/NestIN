-- Task condivisi dal personale: nuova sezione "Task" e riquadro "Da fare" della Panoramica.
--
-- - public.tasks: titolo, note, scadenza facoltativa, persona a cui è assegnato (facoltativa = per tutti),
--   chi l'ha creato e chi l'ha fatto (li scrive il database, non il browser).
-- - Condivisi: chi ha la sezione 'task' (modulo acceso + visibile + permesso del ruolo) vede, crea,
--   spunta e cancella tutti i task.
-- - public.task_people(): nomi del personale attivo, per scegliere a chi assegnare un task
--   (anche l'Insegnante, che non legge la tabella staff).
-- - Nuova sezione 'task': all'inizio la vedono Amministratore e Insegnante.

begin;

create table if not exists public.tasks (
  id bigint generated always as identity primary key,
  title text not null check (length(btrim(title)) between 1 and 200),
  notes text not null default '' check (length(notes) <= 2000),
  due date,
  assigned_to uuid references auth.users on delete set null,
  done_at timestamptz,
  done_by uuid references auth.users on delete set null,
  done_by_name text not null default '',
  created_by uuid references auth.users on delete set null,
  author_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists tasks_open_idx on public.tasks (done_at, due);
alter table public.tasks enable row level security;

create or replace function private.task_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me text := coalesce((select s.name from public.staff s where s.user_id = auth.uid()), '');
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.author_name := me;
    if new.done_at is not null then new.done_at := now(); new.done_by := auth.uid(); new.done_by_name := me; end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.author_name := old.author_name;
    if new.done_at is null then
      new.done_by := null; new.done_by_name := '';
    elsif old.done_at is null then
      new.done_at := now(); new.done_by := auth.uid(); new.done_by_name := me;
    else
      new.done_at := old.done_at; new.done_by := old.done_by; new.done_by_name := old.done_by_name;
    end if;
  end if;
  if new.done_at is null then new.done_by := null; new.done_by_name := ''; end if;
  return new;
end $$;
revoke execute on function private.task_stamp() from public, anon, authenticated;

drop trigger if exists tasks_stamp on public.tasks;
create trigger tasks_stamp before insert or update on public.tasks
  for each row execute function private.task_stamp();

revoke all on public.tasks from anon, authenticated;
grant select, insert, delete on public.tasks to authenticated;
grant update (title, notes, due, assigned_to, done_at) on public.tasks to authenticated;

drop policy if exists "tasks: lettura" on public.tasks;
drop policy if exists "tasks: nuovi" on public.tasks;
drop policy if exists "tasks: modifica" on public.tasks;
drop policy if exists "tasks: cancella" on public.tasks;
create policy "tasks: lettura" on public.tasks for select to authenticated
  using ((select private.can('task')));
create policy "tasks: nuovi" on public.tasks for insert to authenticated
  with check ((select private.can('task')));
create policy "tasks: modifica" on public.tasks for update to authenticated
  using ((select private.can('task'))) with check ((select private.can('task')));
create policy "tasks: cancella" on public.tasks for delete to authenticated
  using ((select private.can('task')));

-- Personale attivo a cui si può assegnare un task (solo nome, niente email o ruolo).
create or replace function public.task_people()
returns table (user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, coalesce(nullif(s.name, ''), 'Senza nome')
  from public.staff s
  where s.active and private.can('task')
  order by 2;
$$;
revoke execute on function public.task_people() from public, anon;
grant execute on function public.task_people() to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.tasks;
exception when duplicate_object then null; end $$;

insert into public.app_modules (key) values ('task') on conflict do nothing;
insert into public.section_visibility (app, key, visible) values ('nestin', 'task', true) on conflict do nothing;
insert into public.role_permissions (role, section, allowed) values
  ('admin', 'task', true),
  ('teacher', 'task', true)
on conflict do nothing;

commit;
