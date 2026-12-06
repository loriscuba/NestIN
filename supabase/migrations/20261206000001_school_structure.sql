-- Organizzazione della scuola scelta dall'Amministratore in Impostazioni:
-- 'sezioni_classi' = sezioni che contengono classi (1 a molti), 'solo_classi', 'solo_sezioni'.
alter table public.school_prefs add column if not exists structure text not null default 'sezioni_classi';
alter table public.school_prefs drop constraint if exists school_prefs_structure_check;
alter table public.school_prefs add constraint school_prefs_structure_check check (structure in ('sezioni_classi','solo_classi','solo_sezioni'));
