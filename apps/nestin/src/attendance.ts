import { useEffect, useState, useSyncExternalStore } from 'react';
import { subscribeTables, supabase, useCloud } from '@nestin/shared';
import { todayRome } from './opsSync';

/**
 * Presenze per data, bambino e classe (tabella attendance, colonna class_id dal 2026-12-09).
 * Personale collegato: Supabase (RLS: Amministratore tutto, Insegnante solo i suoi bambini/classi).
 * Demo senza server: solo in memoria, condivisa tra Presenze, Agenda settimanale e report.
 */

export interface AttRow { kidId: number; day: string; present: boolean; ingresso: string; classId: number | null }

/** Stato di un bambino in un giorno: segnato presente, segnato assente, oppure non ancora segnato. */
export type AttState = 'present' | 'absent' | 'none';

const nowHHMM = (): string =>
  new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

/* ------------------------------------------------------------- demo in memoria */

const demo = new Map<string, AttRow>();
let demoVer = 0;
const demoListeners = new Set<() => void>();
const demoEmit = () => { demoVer++; demoListeners.forEach((l) => l()); };
const demoSub = (l: () => void) => { demoListeners.add(l); return () => { demoListeners.delete(l); }; };
export const useDemoAttendanceVersion = () => useSyncExternalStore(demoSub, () => demoVer, () => demoVer);
/** Presenze di oggi della demo (per la pagina Presenze per sezione). */
export const demoAttendanceToday = (): Record<number, AttRow> =>
  Object.fromEntries([...demo.values()].filter((r) => r.day === todayRome()).map((r) => [r.kidId, r]));

/* ------------------------------------------------------------------ letture */

async function fetchRange(from: string, to: string): Promise<AttRow[]> {
  const out: AttRow[] = [];
  // PostgREST restituisce al massimo 1000 righe per richiesta: si legge a pagine.
  for (let page = 0; page < 50; page++) {
    const { data, error } = await supabase!
      .from('attendance').select('kid_id, day, present, ingresso, class_id')
      .gte('day', from).lte('day', to).order('day').order('kid_id')
      .range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    for (const r of data ?? []) out.push({ kidId: r.kid_id, day: r.day, present: r.present, ingresso: r.ingresso, classId: r.class_id });
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Presenze tra due date (comprese), aggiornate in tempo reale. */
export function useAttendanceRange(from: string, to: string, enabled = true) {
  const cloud = useCloud();
  const live = cloud.role === 'staff' && !!supabase;
  const ver = useDemoAttendanceVersion();
  const [rows, setRows] = useState<AttRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || !from || !to || from > to) { setRows([]); return; }
    if (!live) {
      setRows([...demo.values()].filter((r) => r.day >= from && r.day <= to));
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    fetchRange(from, to).then(
      (r) => { if (alive) { setRows(r); setError(null); setLoading(false); } },
      () => { if (alive) { setError('Non sono riuscito a leggere le presenze da Supabase: riprova.'); setLoading(false); } }
    );
    return () => { alive = false; };
  }, [live, from, to, enabled, ver, tick, cloud.userId]);

  useEffect(() => {
    if (!live || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribeTables('attendance-range', ['attendance'], () => {
      clearTimeout(timer);
      timer = setTimeout(() => setTick((t) => t + 1), 300);
    });
    return () => { clearTimeout(timer); off(); };
  }, [live, enabled]);

  return { rows, loading, error, live, reload: () => setTick((t) => t + 1) };
}

/* ------------------------------------------------------------------ scritture */

/**
 * Segna presenti/assenti alcuni bambini in un giorno, nella classe indicata.
 * L'orario di ingresso si scrive solo per oggi. Restituisce il messaggio d'errore, se c'è.
 */
export async function markAttendance(
  live: boolean, day: string, kidIds: number[], present: boolean, classOf: (kidId: number) => number | null
): Promise<string | null> {
  if (!kidIds.length) return null;
  const ingresso = present && day === todayRome() ? nowHHMM() : '—';
  const rows = kidIds.map((id) => ({ kid_id: id, day, present, ingresso, class_id: classOf(id), updated_at: new Date().toISOString() }));
  if (!live) {
    for (const r of rows) demo.set(`${day}:${r.kid_id}`, { kidId: r.kid_id, day, present, ingresso, classId: r.class_id });
    demoEmit();
    return null;
  }
  try {
    const { error } = await supabase!.from('attendance').upsert(rows);
    return error ? 'Non sono riuscito a salvare la presenza: puoi segnare solo i bambini delle tue classi, con il permesso Presenze.' : null;
  } catch {
    return 'Non sono riuscito a salvare la presenza: controlla la connessione e riprova.';
  }
}

/* ------------------------------------------------------------------ date */

/** AAAA-MM-GG → giorno della settimana ISO (1 = lunedì … 7 = domenica). */
export const isoWeekday = (iso: string): number => {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};

export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** L'ultima data (oggi compreso) che cade nel giorno della settimana indicato. */
export const lastWeekday = (weekday: number, from = todayRome()): string =>
  addDays(from, -((isoWeekday(from) - weekday + 7) % 7));

/** Tutte le date tra from e to (comprese) che cadono nel giorno della settimana indicato. */
export function weekdayDates(weekday: number, from: string, to: string): string[] {
  const out: string[] = [];
  let d = addDays(from, (weekday - isoWeekday(from) + 7) % 7);
  while (d <= to) { out.push(d); d = addDays(d, 7); }
  return out;
}

/** "mercoledì 9 dicembre 2026" */
export const longDate = (iso: string): string =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`));

/** "mer 9 dic" */
export const shortDay = (iso: string): string =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`)).replace(/\./g, '');
