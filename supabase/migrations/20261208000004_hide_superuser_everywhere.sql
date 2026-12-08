-- Il superuser (Loris, solo per i test) non compare da nessuna parte agli altri:
-- - non è tra le persone a cui assegnare un task (tranne che per sé stesso);
-- - le comunicazioni e i task che crea o completa non portano il suo nome.

-- Nome da scrivere come autore: vuoto per il superuser.
create or replace function private.my_public_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when s.is_superuser then '' else s.name end
                   from public.staff s where s.user_id = auth.uid()), '');
$$;
revoke execute on function private.my_public_name() from public, anon, authenticated;

create or replace function private.notice_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.author_name := private.my_public_name();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.author_name := old.author_name;
  end if;
  return new;
end $$;

create or replace function private.task_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me text := private.my_public_name();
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

create or replace function public.task_people()
returns table (user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, coalesce(nullif(s.name, ''), 'Senza nome')
  from public.staff s
  where s.active and private.can('task')
    and (not s.is_superuser or s.user_id = (select auth.uid()))
  order by 2;
$$;

-- Comunicazioni e task già creati o completati dal superuser: tolto il nome.
alter table public.notices disable trigger notices_author;
update public.notices n set author_name = '' from public.staff s
  where s.user_id = n.created_by and s.is_superuser and n.author_name <> '';
alter table public.notices enable trigger notices_author;

alter table public.tasks disable trigger tasks_stamp;
update public.tasks t set author_name = '' from public.staff s
  where s.user_id = t.created_by and s.is_superuser and t.author_name <> '';
update public.tasks t set done_by_name = '' from public.staff s
  where s.user_id = t.done_by and s.is_superuser and t.done_by_name <> '';
alter table public.tasks enable trigger tasks_stamp;
