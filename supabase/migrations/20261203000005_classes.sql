-- Classi composte da bambini, maestre associate a classi o a singoli bambini,
-- e impostazione della scuola che decide quale dei due modi usare.

create table public.classes (
  id integer primary key,
  name text not null check (length(trim(name)) > 0),
  sec text check (sec in ('farm', 'jungle', 'ocean')),
  created_at timestamptz not null default now()
);

-- Un bambino sta in una sola classe.
create table public.class_kids (
  class_id integer not null references public.classes on delete cascade,
  kid_id integer not null unique references public.kids on delete cascade,
  primary key (class_id, kid_id)
);

-- Maestra → classe oppure maestra → bambino (esattamente uno dei due).
create table public.teacher_links (
  id bigint generated always as identity primary key,
  teacher_id uuid not null references public.staff (user_id) on delete cascade,
  class_id integer references public.classes on delete cascade,
  kid_id integer references public.kids on delete cascade,
  check ((class_id is null) <> (kid_id is null)),
  unique nulls not distinct (teacher_id, class_id, kid_id)
);
create index teacher_links_class_id_idx on public.teacher_links (class_id);
create index teacher_links_kid_id_idx on public.teacher_links (kid_id);

-- Impostazioni generali (riga unica). teacher_assign: 'class' = maestre per classe, 'kid' = per bambino.
create table public.school_prefs (
  id integer primary key default 1 check (id = 1),
  teacher_assign text not null default 'class' check (teacher_assign in ('class', 'kid')),
  updated_at timestamptz not null default now()
);
insert into public.school_prefs (id) values (1);

alter table public.classes enable row level security;
alter table public.class_kids enable row level security;
alter table public.teacher_links enable row level security;
alter table public.school_prefs enable row level security;

-- Amministratore: gestisce tutto. Insegnanti: leggono classi e composizione, e i propri collegamenti.
create policy "classes: amministratore" on public.classes
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "classes: il personale legge" on public.classes
  for select to authenticated using ((select private.is_staff()));

create policy "class_kids: amministratore" on public.class_kids
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "class_kids: il personale legge" on public.class_kids
  for select to authenticated using ((select private.is_staff()));
create policy "class_kids: la famiglia vede la classe dei figli" on public.class_kids
  for select to authenticated using (kid_id in (select id from public.kids where family_id in (select private.my_family_ids())));

create policy "teacher_links: amministratore" on public.teacher_links
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "teacher_links: la maestra vede i propri" on public.teacher_links
  for select to authenticated using (teacher_id = (select auth.uid()) and (select private.is_staff()));

create policy "school_prefs: il personale legge" on public.school_prefs
  for select to authenticated using ((select private.is_staff()));
create policy "school_prefs: modifica l'amministratore" on public.school_prefs
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Classi iniziali: una per sezione, con i bambini della sezione.
insert into public.classes (id, name, sec) values (1, 'Farm', 'farm'), (2, 'Jungle', 'jungle'), (3, 'Ocean', 'ocean');
insert into public.class_kids (class_id, kid_id)
  select case k.sec when 'farm' then 1 when 'jungle' then 2 else 3 end, k.id from public.kids k;

alter publication supabase_realtime add table public.classes, public.class_kids, public.teacher_links, public.school_prefs;
