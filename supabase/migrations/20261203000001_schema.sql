-- NestIN: schema iniziale con RLS.
-- Ruoli: gestore (riga in public.staff) = legge e scrive tutto;
-- famiglia (families.user_id = utente loggato) = legge solo i propri bambini e le proprie fatture.

create table public.staff (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table public.families (
  id bigint generated always as identity primary key,
  user_id uuid unique references auth.users on delete set null,
  payer jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.kids (
  id integer primary key,
  family_id bigint references public.families on delete set null,
  sec text not null check (sec in ('farm', 'jungle', 'ocean')),
  name text not null,
  info jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index kids_family_id_idx on public.kids (family_id);

create table public.courses (
  id integer primary key,
  name text not null,
  price numeric(10, 2) not null default 0,
  hours numeric(5, 2) not null default 0,
  descr text not null default ''
);

create table public.enrollments (
  kid_id integer not null references public.kids on delete cascade,
  course_id integer not null references public.courses on delete cascade,
  primary key (kid_id, course_id)
);
create index enrollments_course_id_idx on public.enrollments (course_id);

create table public.school_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Fatture emesse: "data" è la fattura completa (righe, intestatario, totali) da cui
-- NestIN e NestApp rigenerano PDF e XML FatturaPA; "xml" può contenere l'XML inviato allo SdI.
create table public.invoices (
  id bigint generated always as identity primary key,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  seq integer not null,
  number text not null,
  issued_on date not null,
  kid_id integer not null,
  family_id bigint references public.families on delete set null,
  total numeric(10, 2) not null,
  data jsonb not null,
  xml text,
  created_at timestamptz not null default now(),
  unique (month_key, kid_id)
);
create index invoices_family_id_idx on public.invoices (family_id);

-- Funzioni di supporto per le regole (security definer: evitano ricorsioni nelle policy).
create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;

create function public.my_family_ids() returns setof bigint
language sql stable security definer set search_path = '' as $$
  select id from public.families where user_id = (select auth.uid());
$$;

revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.my_family_ids() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.my_family_ids() to authenticated;

-- RLS ovunque; nessun accesso per chi non ha fatto login.
alter table public.staff enable row level security;
alter table public.families enable row level security;
alter table public.kids enable row level security;
alter table public.courses enable row level security;
alter table public.enrollments enable row level security;
alter table public.school_settings enable row level security;
alter table public.invoices enable row level security;

create policy "staff: vede sé stesso" on public.staff
  for select to authenticated using (user_id = (select auth.uid()));

create policy "families: gestore" on public.families
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "families: la propria" on public.families
  for select to authenticated using (user_id = (select auth.uid()));

create policy "kids: gestore" on public.kids
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "kids: i propri figli" on public.kids
  for select to authenticated using (family_id in (select public.my_family_ids()));

create policy "courses: gestore" on public.courses
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create policy "enrollments: gestore" on public.enrollments
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create policy "school_settings: lettura per chi ha fatto login" on public.school_settings
  for select to authenticated using (true);
create policy "school_settings: scrive il gestore" on public.school_settings
  for insert to authenticated with check ((select public.is_staff()));
create policy "school_settings: modifica il gestore" on public.school_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create policy "invoices: gestore" on public.invoices
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "invoices: le proprie" on public.invoices
  for select to authenticated using (family_id in (select public.my_family_ids()));

-- Aggiornamenti in tempo reale (rispettano le stesse regole RLS).
alter publication supabase_realtime add table public.invoices, public.school_settings, public.courses, public.enrollments, public.kids;
