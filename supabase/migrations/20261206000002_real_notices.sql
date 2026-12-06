-- Comunicazioni vere: via gli avvisi di esempio caricati all'avvio, firma di chi scrive,
-- richiesta di conferma facoltativa e notifica push alle famiglie interessate.

-- 1. Gli avvisi di esempio inseriti dalla migrazione dei permessi (nessun autore, stessi titoli della demo).
delete from public.notices
where created_by is null
  and title in ('Colloqui di ottobre', 'Giornata al maneggio', 'Laboratorio di cucina', 'Retta di ottobre');

-- 2. Chi ha scritto la comunicazione: lo decide il database, non il browser.
alter table public.notices add column if not exists author_name text not null default '';

create or replace function private.notice_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.author_name := coalesce((select s.name from public.staff s where s.user_id = auth.uid()), '');
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.author_name := old.author_name;
  end if;
  return new;
end $$;
revoke execute on function private.notice_author() from public, anon, authenticated;

drop trigger if exists notices_author on public.notices;
create trigger notices_author before insert or update on public.notices
  for each row execute function private.notice_author();

-- 3. Testo del pulsante di conferma: breve.
alter table public.notices drop constraint if exists notices_action_check;
alter table public.notices add constraint notices_action_check
  check ((action is null or length(action) between 1 and 80) and (done_label is null or length(done_label) between 1 and 80));

-- 4. Nuova comunicazione → notifica push alle famiglie a cui è rivolta (solo se in NestApp gli Avvisi sono visibili).
create or replace function private.notice_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.visible('nestapp', 'avvisi') then
    perform private.call_push(jsonb_build_object('action', 'notice', 'noticeId', new.id));
  end if;
  return new;
end $$;
revoke execute on function private.notice_push() from public, anon, authenticated;

drop trigger if exists notices_push on public.notices;
create trigger notices_push after insert on public.notices
  for each row execute function private.notice_push();

-- 5. Le conferme delle famiglie arrivano in tempo reale anche in NestIN.
do $$ begin
  alter publication supabase_realtime add table public.notice_replies;
exception when duplicate_object then null; end $$;
