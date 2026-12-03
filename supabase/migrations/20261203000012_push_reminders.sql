-- Notifiche push: promemoria 2 giorni prima del colloquio e avviso quando la maestra conferma o rifiuta.
--
-- push_settings (riga unica, nessuna policy: solo la chiave di servizio la legge):
--   - vapid_public / vapid_private: chiavi VAPID, generate dalla funzione push-send al primo uso,
--     quindi la chiave privata non esce mai dal server (né nel repo né in chat);
--   - secret: segreto casuale generato qui, con cui il database chiama push-send.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table public.push_settings (
  id integer primary key default 1 check (id = 1),
  vapid_public text,
  vapid_private text,
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table public.push_settings enable row level security;
insert into public.push_settings (id) values (1);

-- Chiama la funzione push-send (asincrono, non blocca il salvataggio).
create function private.call_push(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://krldyguympndhhkuvkhe.supabase.co/functions/v1/push-send',
    body := payload,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-push-secret', (select secret from public.push_settings where id = 1)));
end $$;
revoke execute on function private.call_push(jsonb) from public, anon, authenticated;

-- La maestra conferma o rifiuta → avviso alla famiglia.
create function private.meeting_status_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_kid_id is not null and new.booking_status in ('confermato', 'rifiutato')
     and new.booking_status is distinct from old.booking_status then
    perform private.call_push(jsonb_build_object('action', 'status', 'slotId', new.id));
  end if;
  return new;
end $$;
create trigger meeting_status_push after update of booking_status on public.meeting_slots
  for each row execute function private.meeting_status_push();

-- Ogni giorno alle 17:00 UTC (18:00 ora italiana d'inverno): promemoria per i colloqui tra 2 giorni.
select cron.schedule('nestapp-promemoria-colloqui', '0 17 * * *', $$ select private.call_push('{"action":"reminders"}'::jsonb) $$);
