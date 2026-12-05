-- Cambio obbligatorio della password provvisoria.
--
-- Ogni account del personale creato dall'Amministratore (o con la password reimpostata) riceve una
-- password provvisoria e must_change_password = true. Finché non la cambia:
-- - l'app mostra solo la schermata "Scegli la tua password";
-- - il database non gli lascia leggere né scrivere nulla (is_staff, is_admin, can, is_superuser = false);
-- - la funzione admin-users rifiuta le sue richieste.
-- Quando l'utente cambia la password (auth.updateUser), il trigger su auth.users toglie il flag.
-- La funzione admin-users rimette il flag DOPO aver impostato una nuova password provvisoria.

alter table public.staff add column if not exists must_change_password boolean not null default false;

-- Gli account esistenti sono stati creati con una password provvisoria: va cambiata al prossimo accesso.
update public.staff set must_change_password = true;

create or replace function private.password_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.staff set must_change_password = false, updated_at = now()
    where user_id = new.id and must_change_password;
  end if;
  return new;
end $$;
revoke execute on function private.password_changed() from public, anon, authenticated;

create trigger on_auth_password_changed after update of encrypted_password on auth.users
  for each row execute function private.password_changed();

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and role = 'admin' and active and not must_change_password);
$$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and active and not must_change_password);
$$;

create or replace function private.is_superuser() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and is_superuser and active and not must_change_password);
$$;
