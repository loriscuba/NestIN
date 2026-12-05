import { useEffect, useSyncExternalStore } from 'react';
import { DEFAULT_SECTIONS, SECTIONS, SECTION_IDS } from './data';
import type { SchoolSection, SectionId } from './types';
import { subscribeTables, supabase } from './cloud';

/**
 * Sezioni della scuola (es. Farm, Jungle, Ocean): le configura l'Amministratore in
 * Impostazioni e stanno su Supabase (tabella school_sections). Tutte le pagine leggono
 * SECTIONS / SECTION_IDS, che questo file tiene allineati al database in tempo reale.
 * Nella demo senza server valgono DEFAULT_SECTIONS, solo in memoria.
 */

let version = 0;
let live = false;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((l) => l()); };

/** Colori delle etichette per le sezioni che non hanno già uno stile fisso nel tema. */
const DEFAULT_COLOR: Record<string, string> = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s.color]));
const mix = (hex: string, to: number, w: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - w) + to * w));
  return `rgb(${c.join(',')})`;
};
function paint(list: SchoolSection[]) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('nestin-sections') as HTMLStyleElement | null;
  if (!el) { el = document.createElement('style'); el.id = 'nestin-sections'; document.head.appendChild(el); }
  el.textContent = list
    .filter((s) => /^[a-z][a-z0-9-]*$/.test(s.id) && /^#[0-9a-f]{6}$/i.test(s.color))
    .map((s) => {
      const vars = `:root{--${s.id}:${s.color}}`;
      if (DEFAULT_COLOR[s.id]?.toLowerCase() === s.color.toLowerCase()) return vars;
      const bg = mix(s.color, 255, 0.78), fg = mix(s.color, 0, 0.55);
      return `${vars}.badge.${s.id},.avatar.${s.id}{background:${bg};color:${fg}}`;
    }).join('\n');
}

/** Sostituisce le sezioni in uso (in ordine) e aggiorna tutte le pagine. */
export function applySections(list: SchoolSection[]) {
  const store = SECTIONS as Record<string, SchoolSection>;
  for (const k of Object.keys(store)) delete store[k];
  for (const s of list) store[s.id] = s;
  SECTION_IDS.splice(0, SECTION_IDS.length, ...list.map((s) => s.id));
  paint(list);
  emit();
}

export const sectionList = (): SchoolSection[] => SECTION_IDS.map((id) => SECTIONS[id]);

type Row = { id: string; name: string; tag: string | null; descr: string | null; capacity: number; educatrici: number; retta: number | string; color: string; sort: number };
const fromRow = (r: Row): SchoolSection => ({
  id: r.id, name: r.name, tag: r.tag ?? '', desc: r.descr ?? '', capacity: r.capacity, educatrici: r.educatrici, retta: Number(r.retta), color: r.color
});

/** Rilegge le sezioni da Supabase (se non risponde restano quelle che ci sono). */
export async function loadSections(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from('school_sections').select('id, name, tag, descr, capacity, educatrici, retta, color, sort').order('sort').order('id');
  if (error || !data?.length) return false;
  live = true;
  applySections((data as Row[]).map(fromRow));
  return true;
}

/**
 * Da chiamare una volta nella radice di ogni app, dopo il login: carica le sezioni e le
 * tiene aggiornate. Restituisce un numero che cambia a ogni modifica (fa ridisegnare l'app).
 */
export function useSchoolSectionsSync(userKey: string | null | undefined): number {
  const v = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);
  useEffect(() => {
    if (!supabase || !userKey) return;
    void loadSections();
    return subscribeTables('school-sections', ['school_sections'], () => void loadSections());
  }, [userKey]);
  return v;
}

/** Le sezioni arrivano da Supabase (false = demo in memoria). */
export const sectionsLive = (): boolean => live;

/** Id nuovo dal nome: "Pulcini" → "s-pulcini" (prefisso per non scontrarsi con gli stili del tema). */
export function newSectionId(name: string): SectionId {
  const base = 's-' + (name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'sezione');
  let id = base, i = 2;
  while (SECTION_IDS.includes(id)) id = `${base}-${i++}`;
  return id;
}

export function checkSection(s: SchoolSection): string | null {
  if (!s.name.trim()) return 'Scrivi il nome della sezione.';
  if (s.name.trim().length > 40) return 'Il nome è troppo lungo (massimo 40 caratteri).';
  if (sectionList().some((x) => x.id !== s.id && x.name.trim().toLowerCase() === s.name.trim().toLowerCase())) return 'Esiste già una sezione con questo nome.';
  if (![s.capacity, s.educatrici, s.retta].every((n) => Number.isFinite(n) && n >= 0)) return 'Posti, educatrici e retta devono essere numeri non negativi.';
  if (!/^#[0-9a-f]{6}$/i.test(s.color)) return 'Scegli un colore.';
  return null;
}

/** Solo l'Amministratore: crea o modifica una sezione. Errore in italiano, oppure null. */
export async function saveSection(s: SchoolSection, userId?: string | null): Promise<string | null> {
  const bad = checkSection(s);
  if (bad) return bad;
  const clean = { ...s, name: s.name.trim(), tag: s.tag.trim(), desc: s.desc.trim() };
  const exists = SECTION_IDS.includes(s.id);
  if (!supabase || !live) {
    applySections(exists ? sectionList().map((x) => (x.id === s.id ? clean : x)) : [...sectionList(), clean]);
    return null;
  }
  const sort = exists ? SECTION_IDS.indexOf(s.id) + 1 : SECTION_IDS.length + 1;
  const { error } = await supabase.from('school_sections').upsert({
    id: clean.id, name: clean.name, tag: clean.tag, descr: clean.desc, capacity: Math.round(clean.capacity), educatrici: Math.round(clean.educatrici),
    retta: clean.retta, color: clean.color, sort, updated_at: new Date().toISOString(), updated_by: userId ?? null
  });
  if (error) return error.code === '23505' ? 'Esiste già una sezione con questo nome.' : 'Non sono riuscito a salvare: solo l’Amministratore può modificare le sezioni.';
  await loadSections();
  return null;
}

/** Sposta una sezione su (-1) o giù (+1) nell'ordine. */
export async function moveSection(id: SectionId, dir: -1 | 1): Promise<string | null> {
  const ids = [...SECTION_IDS];
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  if (!supabase || !live) { applySections(ids.map((x) => SECTIONS[x])); return null; }
  const res = await Promise.all([ids[i], ids[j]].map((x) => supabase!.from('school_sections').update({ sort: ids.indexOf(x) + 1 }).eq('id', x)));
  await loadSections();
  return res.some((r) => r.error) ? 'Non sono riuscito a cambiare l’ordine.' : null;
}

/** Elimina una sezione vuota (senza bambini, classi o slot dei colloqui). */
export async function deleteSection(id: SectionId, inUse: number): Promise<string | null> {
  if (SECTION_IDS.length <= 1) return 'Serve almeno una sezione.';
  if (inUse > 0) return 'Prima sposta i bambini in un’altra sezione (dalla scheda Bambini).';
  if (!supabase || !live) { applySections(sectionList().filter((s) => s.id !== id)); return null; }
  const { error } = await supabase.from('school_sections').delete().eq('id', id);
  if (error) return error.code === '23503'
    ? 'La sezione è ancora usata da bambini, classi, o slot dei colloqui: spostali prima di eliminarla.'
    : 'Non sono riuscito a eliminare la sezione: solo l’Amministratore può farlo.';
  await loadSections();
  return null;
}
