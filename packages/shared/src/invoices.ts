import { useEffect, useRef, useState } from 'react';
import { isAdmin, subscribeTables, supabase, useCloud } from './cloud';
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from './data';
import { buildInvoices, type Invoice } from './billing';

/**
 * Fatture emesse dalla segreteria (AAAA-MM → fatture), condivise tra NestIN e NestApp.
 *
 * Finché non c'è un backend sono salvate in localStorage: le due app, aperte nello stesso
 * browser e sullo stesso indirizzo (es. GitHub Pages), leggono le stesse fatture e si
 * aggiornano subito quando l'altra scheda le cambia (evento `storage`).
 */
const KEY = 'nestin.invoices.v2';

/** Mese precedente già fatturato all'avvio della demo (settembre, numeri 1/00…). */
export const INITIAL_ISSUED: Record<string, Invoice[]> = {
  '2026-09': buildInvoices('2026-09', INITIAL_KIDS, INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT, 1)
};

const load = (): Record<string, Invoice[]> => {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return INITIAL_ISSUED;
};
const writeLocal = (v: Record<string, Invoice[]>) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };

const byMonth = (list: Invoice[]): Record<string, Invoice[]> => {
  const out: Record<string, Invoice[]> = {};
  for (const i of [...list].sort((a, b) => a.seq - b.seq)) (out[i.monthKey] ??= []).push(i);
  return out;
};

/** Scrive su Supabase solo i mesi aggiunti o tolti rispetto a prima. */
async function pushDiff(prev: Record<string, Invoice[]>, next: Record<string, Invoice[]>): Promise<void> {
  const sb = supabase!;
  const removed = Object.keys(prev).filter((m) => !next[m]?.length);
  for (const m of removed) {
    const { error } = await sb.from('invoices').delete().eq('month_key', m);
    if (error) throw error;
  }
  const added = Object.keys(next).filter((m) => next[m]?.length && !prev[m]?.length).flatMap((m) => next[m]);
  if (!added.length) return;
  // La famiglia di ogni bambino (i bambini importati solo in questo browser non ne hanno).
  const fam = await sb.from('kids').select('id, family_id').in('id', [...new Set(added.map((i) => i.kidId))]);
  if (fam.error) throw fam.error;
  const famOf = new Map(fam.data.map((k) => [k.id as number, k.family_id as number | null]));
  const { error } = await sb.from('invoices').insert(added.map((i) => ({
    month_key: i.monthKey, seq: i.seq, number: i.number, issued_on: i.date, kid_id: i.kidId,
    family_id: famOf.get(i.kidId) ?? null, total: i.total, data: i
  })));
  if (error) throw error;
}

/**
 * - Gestore o famiglia collegati: le fatture arrivano da Supabase (la famiglia vede solo le
 *   proprie, lo decide il database) e si aggiornano in tempo reale su tutti i dispositivi.
 * - Senza login o se Supabase non risponde: come prima, localStorage + evento `storage`.
 */
export function useIssuedInvoices() {
  const cloud = useCloud();
  /** Le fatture le leggono solo l'Amministratore (tutte) e la famiglia (le proprie). */
  const admin = isAdmin(cloud);
  const live = admin || cloud.role === 'family';
  const [local, setLocal] = useState<Record<string, Invoice[]>>(load);
  const [remote, setRemote] = useState<Record<string, Invoice[]> | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const remoteRef = useRef(remote);
  remoteRef.current = remote;

  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setLocal(load()); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  useEffect(() => {
    if (!live || !supabase) { setRemote(null); return; }
    let alive = true;
    const fetchAll = async () => {
      const { data, error } = await supabase!.from('invoices').select('data').order('seq');
      if (!alive) return;
      if (error) { setRemote(null); setSyncError('Supabase non risponde: mostro le fatture salvate in questo browser.'); return; }
      const grouped = byMonth(data.map((r) => r.data as Invoice));
      setRemote(grouped);
      setSyncError(null);
      // Il gestore tiene anche una copia nel browser: serve se poi Supabase non risponde.
      if (admin) { writeLocal(grouped); setLocal(grouped); }
    };
    void fetchAll();
    const off = subscribeTables('invoices', ['invoices'], () => void fetchAll());
    return () => { alive = false; off(); };
  }, [live, admin, cloud.userId]);

  const invoices = remote ?? local;

  const save = (fn: (cur: Record<string, Invoice[]>) => Record<string, Invoice[]>) => {
    const cur = remoteRef.current;
    if (cur && admin) {
      const next = fn(cur);
      setRemote(next);
      writeLocal(next);
      setLocal(next);
      pushDiff(cur, next).then(
        () => setSyncError(null),
        () => { setSyncError('Non sono riuscito a salvare le fatture su Supabase: riprova.'); setRemote(cur); }
      );
      return;
    }
    setLocal((c) => { const next = fn(c); writeLocal(next); return next; });
  };
  return { invoices, save, synced: remote !== null, syncError };
}
