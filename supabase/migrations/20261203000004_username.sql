-- Nome utente per l'accesso del personale (es. "lorisc"), in alternativa all'email.
-- La corrispondenza nome utente → email la legge solo la funzione "username-login" lato server,
-- così chi prova un nome utente non scopre l'email associata.
alter table public.staff
  add column if not exists username text unique check (username ~ '^[a-z0-9._-]{3,32}$');
