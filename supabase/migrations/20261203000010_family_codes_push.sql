-- Accesso dei genitori a NestApp con un codice dato dalla scuola, e iscrizioni alle notifiche push.
--
-- family_codes: un codice per famiglia (vale per tutti i suoi figli e per più telefoni, es. mamma e papà).
--   Nel database c'è solo l'impronta SHA-256 del codice: chi legge la tabella non può ricavarlo.
--   Nessuna policy: la leggono/scrivono solo le funzioni "family-code" (Amministratore) e
--   "family-code-login" (riscatto) con la chiave di servizio, lato server.
-- code_attempts: tentativi sbagliati per IP, per bloccare chi prova codici a caso.
-- push_subscriptions: i telefoni su cui il genitore ha attivato le notifiche.

create table public.family_codes (
  family_id bigint primary key references public.families on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users on delete set null,
  last_used_at timestamptz
);
alter table public.family_codes enable row level security;

create table public.code_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index code_attempts_ip_at_idx on public.code_attempts (ip, at);
alter table public.code_attempts enable row level security;

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

create policy "push: le proprie" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "push: aggiunge le proprie" on public.push_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "push: toglie le proprie" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Salva (o sposta sull'utente collegato) l'iscrizione di questo telefono.
-- Serve una funzione perché lo stesso telefono può essere stato usato da un altro account.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'Iscrizione non valida'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 300))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
