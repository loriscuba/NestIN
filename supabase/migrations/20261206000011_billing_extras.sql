-- Prestazioni una tantum (es. "Esame Cambridge Starter 16 gennaio") assegnate a più bambini,
-- voci manuali per un solo bambino (centro estivo, iscrizione, acconto) e pagamenti in tranche
-- (una fattura che copre più mesi). Le gestisce chi ha la sezione Fatturazione (private.can).

create table if not exists public.billing_extras (
  id bigint generated always as identity primary key,
  kind text not null default 'gruppo' check (kind in ('gruppo', 'singola')),
  name text not null check (length(trim(name)) > 0),
  descr text not null default '',
  amount numeric(10, 2) not null,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  service_date date,
  separate boolean not null default false,
  copied_from bigint references public.billing_extras on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists billing_extras_month_idx on public.billing_extras (month_key);
create index if not exists billing_extras_copied_idx on public.billing_extras (copied_from);

create table if not exists public.billing_extra_kids (
  extra_id bigint not null references public.billing_extras on delete cascade,
  kid_id integer not null references public.kids on delete cascade,
  primary key (extra_id, kid_id)
);
create index if not exists billing_extra_kids_kid_idx on public.billing_extra_kids (kid_id);

create table if not exists public.billing_plans (
  kid_id integer primary key references public.kids on delete cascade,
  -- [{ "from": "2026-09", "to": "2027-01" }, …]: ogni tranche si fattura nel suo primo mese
  ranges jsonb not null default '[]'::jsonb check (jsonb_typeof(ranges) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.billing_extras enable row level security;
alter table public.billing_extra_kids enable row level security;
alter table public.billing_plans enable row level security;

create policy "billing_extras: fatturazione" on public.billing_extras
  for all to authenticated using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));
create policy "billing_extra_kids: fatturazione" on public.billing_extra_kids
  for all to authenticated using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));
create policy "billing_plans: fatturazione" on public.billing_plans
  for all to authenticated using ((select private.can('fatturazione'))) with check ((select private.can('fatturazione')));

-- Un bambino può avere più fatture nello stesso mese (fattura a parte per una prestazione):
-- il vincolo passa da (mese, bambino) a (mese, numero progressivo).
alter table public.invoices drop constraint if exists invoices_month_key_kid_id_key;
alter table public.invoices add constraint invoices_month_key_seq_key unique (month_key, seq);
create index if not exists invoices_kid_id_idx on public.invoices (kid_id);

alter publication supabase_realtime add table public.billing_extras, public.billing_extra_kids, public.billing_plans;
