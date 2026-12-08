-- Dati economici e fiscali dei genitori solo a chi ha Fatturazione (richiesta di Loris, 2026-12-08).
-- Prima le maestre (is_staff) potevano leggere kids.info.payer (nome, CF, indirizzo del genitore)
-- e gli avvisi di pagamento con gli importi. L'app non li mostrava, ma il database li dava.
begin;

-- 1) Intestatario fattura del bambino in una tabella a parte, solo Fatturazione.
create table if not exists public.kid_payers (
  kid_id bigint primary key references public.kids(id) on delete cascade,
  payer jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.kid_payers enable row level security;
drop policy if exists "kid_payers: fatturazione" on public.kid_payers;
create policy "kid_payers: fatturazione" on public.kid_payers for all to authenticated
  using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));
grant select, insert, update, delete on public.kid_payers to authenticated;

insert into public.kid_payers (kid_id, payer)
  select id, info->'payer' from public.kids where info ? 'payer' and jsonb_typeof(info->'payer') = 'object'
  on conflict (kid_id) do update set payer = excluded.payer, updated_at = now();
update public.kids set info = info - 'payer' where info ? 'payer';
-- Non deve più finire dentro kids.info (che le maestre leggono).
alter table public.kids drop constraint if exists kids_info_no_payer;
alter table public.kids add constraint kids_info_no_payer check (not (info ? 'payer'));

-- 2) Avvisi di pagamento: li legge solo chi ha Fatturazione o Rette (non più chi ha solo Bambini).
drop policy if exists "payment_notices: il personale legge" on public.payment_notices;
create policy "payment_notices: il personale legge" on public.payment_notices for select to authenticated
  using ((select private.can_any(array['fatturazione', 'rette'])));

-- 3) Stato rette (tabella vecchia, non più usata dall'app): solo chi ha Rette.
drop policy if exists "fee_status: il personale con Rette o Panoramica legge" on public.fee_status;
create policy "fee_status: il personale con Rette legge" on public.fee_status for select to authenticated
  using ((select private.can('rette')));

commit;
