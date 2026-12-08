-- Avviso di pagamento → notifica ai genitori (campanella NestApp + push sul telefono).
--
-- - La scuola pubblica l'avviso (insert in payment_notices, stato 'sent') → "Avviso di pagamento".
-- - La scuola manda il promemoria (reminded_at cambia, avviso ancora da pagare) → "Promemoria pagamento".
-- Toccando la notifica si apre la sezione Rette (link '/rette').
-- Nuovo tipo 'pagamento' in family_notifications.kind.

alter table public.family_notifications drop constraint if exists family_notifications_kind_check;
alter table public.family_notifications add constraint family_notifications_kind_check
  check (kind in ('confermato', 'rifiutato', 'fissato', 'spostato', 'annullato', 'promemoria', 'pagamento'));

create or replace function private.payment_notice_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fam integer;
  kid_name text;
  mese text;
  importo text;
  scad text;
  t text;
  b text;
begin
  if new.status <> 'sent' then return new; end if;
  if tg_op = 'UPDATE' and (new.reminded_at is null or new.reminded_at is not distinct from old.reminded_at) then return new; end if;
  select family_id, split_part(name, ' ', 1) into fam, kid_name from public.kids where id = new.kid_id;
  if fam is null then return new; end if;
  mese := coalesce(nullif(split_part(new.data->>'monthLabel', ' ', 1), ''), new.month_key);
  importo := '€ ' || replace(to_char(new.total, 'FM999990.00'), '.', ',');
  scad := to_char(new.due, 'DD/MM');
  if tg_op = 'INSERT' then
    t := 'Avviso di pagamento';
    b := 'Retta di ' || mese || ' per ' || coalesce(kid_name, 'vostro figlio') || ': ' || importo
      || ' entro il ' || scad || '. IBAN e causale in Rette.';
  else
    t := 'Promemoria pagamento';
    b := 'La retta di ' || mese || ' per ' || coalesce(kid_name, 'vostro figlio') || ' (' || importo || ', scadenza ' || scad
      || ') risulta ancora da pagare. Se avete già fatto il bonifico, ignorate questo messaggio.';
  end if;
  insert into public.family_notifications (family_id, kid_id, kind, title, body, link)
    values (fam, new.kid_id, 'pagamento', t, b, '/rette');
  perform private.call_push(jsonb_build_object('action', 'family', 'kidId', new.kid_id, 'title', t, 'body', b,
    'tag', 'pagamento-' || new.kid_id || '-' || new.month_key, 'link', '/rette'));
  return new;
end $$;
revoke execute on function private.payment_notice_notify() from public, anon, authenticated;

drop trigger if exists payment_notice_notify on public.payment_notices;
create trigger payment_notice_notify after insert or update of reminded_at on public.payment_notices
  for each row execute function private.payment_notice_notify();
