-- Avvisi di pagamento: P.E. Savona SRL emette la fattura solo DOPO l'incasso.
--
-- Flusso per bambino e mese: da avvisare (nessuna riga) → avviso inviato (status 'sent')
-- → pagato (status 'paid', paid_on) → fattura emessa (riga in public.invoices).
-- "data" è la fotografia dell'avviso (righe, intestatario, totali, causale): la fattura
-- si costruisce da qui, così l'importo fatturato è quello che la famiglia ha pagato.

create table if not exists public.payment_notices (
  id bigint generated always as identity primary key,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  kid_id integer not null references public.kids on delete cascade,
  status text not null default 'sent' check (status in ('sent', 'paid')),
  total numeric(10, 2) not null,
  due date not null,
  data jsonb not null,
  sent_at timestamptz not null default now(),
  paid_on date,
  reminded_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (month_key, kid_id),
  check ((status = 'paid') = (paid_on is not null))
);
create index if not exists payment_notices_kid_id_idx on public.payment_notices (kid_id);

alter table public.payment_notices enable row level security;

-- Personale: legge chi ha Fatturazione, Rette o Bambini; crea/cancella chi ha Fatturazione;
-- segna pagato (o invia promemoria) chi ha Fatturazione o Rette.
create policy "payment_notices: il personale legge" on public.payment_notices
  for select to authenticated using ((select private.can_any(array['fatturazione', 'rette', 'bambini'])));
create policy "payment_notices: fatturazione crea" on public.payment_notices
  for insert to authenticated with check ((select private.can('fatturazione')));
create policy "payment_notices: fatturazione o rette aggiorna" on public.payment_notices
  for update to authenticated
  using ((select private.can_any(array['fatturazione', 'rette'])))
  with check ((select private.can_any(array['fatturazione', 'rette'])));
create policy "payment_notices: fatturazione toglie gli avvisi non pagati" on public.payment_notices
  for delete to authenticated using ((select private.can('fatturazione')) and status = 'sent');
-- Famiglia: vede gli avvisi dei propri figli se in NestApp la sezione Rette è visibile.
create policy "payment_notices: la famiglia vede i propri" on public.payment_notices
  for select to authenticated using (kid_id in (select private.my_kid_ids()) and (select private.visible('nestapp', 'rette')));

-- Con la fattura emessa l'avviso non si tocca più (si annulla prima la fattura).
create or replace function private.guard_payment_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.invoices i where i.month_key = old.month_key and i.kid_id = old.kid_id) then
    if tg_op = 'DELETE' then
      raise exception 'La fattura di questo mese è già stata emessa: l''avviso non si può togliere.';
    end if;
    if new.status is distinct from old.status or new.paid_on is distinct from old.paid_on
       or new.total is distinct from old.total or new.data is distinct from old.data then
      raise exception 'La fattura di questo mese è già stata emessa: l''avviso non si può modificare.';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); return new; end if;
  return old;
end $$;
drop trigger if exists guard_payment_notice on public.payment_notices;
create trigger guard_payment_notice before update or delete on public.payment_notices
  for each row execute function private.guard_payment_notice();

-- Una nuova fattura si può emettere solo se la famiglia ha pagato l'avviso di quel mese.
-- Le fatture già emesse prima di questo flusso restano come sono.
create or replace function private.invoice_needs_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.payment_notices n
    where n.month_key = new.month_key and n.kid_id = new.kid_id and n.status = 'paid'
  ) then
    raise exception 'Fattura non emessa: manca il pagamento dell''avviso di questo mese.';
  end if;
  return new;
end $$;
drop trigger if exists invoice_needs_payment on public.invoices;
create trigger invoice_needs_payment before insert on public.invoices
  for each row execute function private.invoice_needs_payment();

alter publication supabase_realtime add table public.payment_notices;
