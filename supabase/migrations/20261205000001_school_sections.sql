-- Sezioni della scuola configurabili dall'Amministratore (prima erano fisse: farm, jungle, ocean).
-- Nome, età, descrizione, posti, educatrici, retta mensile, colore e ordine stanno qui;
-- bambini, classi e slot dei colloqui puntano alla sezione con una chiave esterna.

create table if not exists public.school_sections (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{0,29}$'),
  name text not null check (length(btrim(name)) between 1 and 40),
  tag text not null default '',
  descr text not null default '',
  capacity int not null default 0 check (capacity >= 0),
  educatrici int not null default 0 check (educatrici >= 0),
  retta numeric(10, 2) not null default 0 check (retta >= 0),
  color text not null default '#8a94a6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create unique index if not exists school_sections_name_key on public.school_sections (lower(btrim(name)));
create index if not exists school_sections_updated_by_idx on public.school_sections (updated_by);

insert into public.school_sections (id, name, tag, descr, capacity, educatrici, retta, color, sort) values
  ('farm', 'Farm', 'Sezione primavera', 'Bambini sotto i 3 anni', 6, 2, 420, '#e0a21a', 1),
  ('jungle', 'Jungle', '3 anni', 'Scuola dell''infanzia', 7, 1, 380, '#2e8b63', 2),
  ('ocean', 'Ocean', '4-6 anni', 'Scuola dell''infanzia', 6, 1, 380, '#2a7bbf', 3)
on conflict (id) do nothing;

alter table public.school_sections enable row level security;
-- Nome e colore servono anche ai genitori (NestApp), quindi lettura a chi ha fatto login.
create policy "school_sections: lettura per chi ha fatto login" on public.school_sections
  for select to authenticated using (true);
create policy "school_sections: inserisce l'amministratore" on public.school_sections
  for insert to authenticated with check ((select private.is_admin()));
create policy "school_sections: modifica l'amministratore" on public.school_sections
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "school_sections: elimina l'amministratore" on public.school_sections
  for delete to authenticated using ((select private.is_admin()));
grant select, insert, update, delete on public.school_sections to authenticated;

-- Dai valori fissi alla chiave esterna: una sezione usata non si può eliminare.
alter table public.kids drop constraint if exists kids_sec_check;
alter table public.classes drop constraint if exists classes_sec_check;
alter table public.meeting_slots drop constraint if exists meeting_slots_sec_check;
alter table public.kids add constraint kids_sec_fkey foreign key (sec) references public.school_sections (id) on update cascade;
alter table public.classes add constraint classes_sec_fkey foreign key (sec) references public.school_sections (id) on update cascade;
alter table public.meeting_slots add constraint meeting_slots_sec_fkey foreign key (sec) references public.school_sections (id) on update cascade;
create index if not exists kids_sec_idx on public.kids (sec);
create index if not exists classes_sec_idx on public.classes (sec);
create index if not exists meeting_slots_sec_idx on public.meeting_slots (sec);

-- Avvisi: il destinatario diventa l'id della sezione ('Tutti' oppure 'farm'…), così
-- rinominare una sezione non fa sparire gli avvisi ai genitori.
alter table public.notices drop constraint if exists notices_target_check;
update public.notices set target = lower(target) where target <> 'Tutti' and target <> lower(target);
alter table public.notices add constraint notices_target_check check (target = 'Tutti' or target ~ '^[a-z][a-z0-9-]{0,29}$');
alter policy "notices: la famiglia vede quelle per i propri figli" on public.notices
  using ((select private.visible('nestapp', 'avvisi')) and (target = 'Tutti' or exists (
    select 1 from public.kids k where k.id in (select private.my_kid_ids()) and k.sec = notices.target)));

alter publication supabase_realtime add table public.school_sections;
