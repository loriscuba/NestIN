import { useEffect, useRef, useState } from 'react';
import { isAdmin, subscribeTables, supabase, useCloud } from './cloud';
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from './data';
import { buildInvoices, type Invoice } from './billing';

/**
 * Fatture emesse dalla segreteria (AAAA-MM → fatture), condivise tra NestIN e NestApp.
 * Stanno solo su Supabase: nel browser non si salva niente. Nella demo senza server
 * si parte da settembre già fatturato, in memoria (si perde ricaricando).
 */

/** Mese precedente già fatturato all'avvio della demo (settembre, numeri 1/00…). */
export const INITIAL_ISSUED: Record<string, Invoice[]> = {
  '2026-09': buildInvoices('2026-09', INITIAL_KIDS, INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT, 1)
};


const byMonth = (list: Invoice[]): Record<string, Invoice[]> => {
  const out: Record<string, Invoice[]> = {};
  for (const i of [...list].sort((a, b) => a.seq - b.seq)) (out[i.monthKey] ??= []).push(i);
  return out;
};

const keyOf = (i: Invoice): string => `${i.monthKey}:${i.kidId}`;

/** Scrive su Supabase solo le fatture aggiunte o tolte rispetto a prima (per mese e bambino). */
async function pushDiff(prev: Record<string, Invoice[]>, next: Record<string, Invoice[]>): Promise<void> {
  const sb = supabase!;
  const before = new Map(Object.values(prev).flat().map((i) => [keyOf(i), i]));
  const after = new Map(Object.values(next).flat().map((i) => [keyOf(i), i]));
  for (const [k, i] of before) {
    if (after.has(k)) continue;
    const { error } = await sb.from('invoices').delete().eq('month_key', i.monthKey).eq('kid_id', i.kidId);
    if (error) throw error;
  }
  const added = [...after].filter(([k]) => !before.has(k)).map(([, i]) => i);
  if (!added.length) return;
  // La famiglia di ogni bambino (se manca, la fattura resta senza famiglia).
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
 * - Demo senza server: fatture di esempio in memoria.
 */
/** `manage`: il personale collegato con la sezione Fatturazione (permessi per ruolo); se omesso, l'Amministratore. */
export function useIssuedInvoices(manage?: boolean) {
  const cloud = useCloud();
  /** Le fatture le leggono solo l'Amministratore (tutte) e la famiglia (le proprie). */
  const admin = cloud.role === 'staff' && (manage ?? isAdmin(cloud));
  const live = admin || cloud.role === 'family';
  const [local, setLocal] = useState<Record<string, Invoice[]>>(INITIAL_ISSUED);
  const [remote, setRemote] = useState<Record<string, Invoice[]> | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const remoteRef = useRef(remote);
  remoteRef.current = remote;

  useEffect(() => {
    if (!live || !supabase) { setRemote(null); return; }
    let alive = true;
    const fetchAll = async () => {
      const { data, error } = await supabase!.from('invoices').select('data').order('seq');
      if (!alive) return;
      if (error) { setSyncError('Supabase non risponde: non riesco a leggere le fatture. Riprova tra poco.'); return; }
      const grouped = byMonth(data.map((r) => r.data as Invoice));
      setRemote(grouped);
      setSyncError(null);
    };
    void fetchAll();
    const off = subscribeTables('invoices', ['invoices'], () => void fetchAll());
    return () => { alive = false; off(); };
  }, [live, admin, cloud.userId]);

  /** Collegati: solo quello che c'è su Supabase (vuoto finché non arriva). */
  const invoices = live ? remote ?? {} : local;

  /** Applica la modifica; collegati la scrive su Supabase. Restituisce un errore in italiano, oppure null. */
  const save = async (fn: (cur: Record<string, Invoice[]>) => Record<string, Invoice[]>): Promise<string | null> => {
    const cur = remoteRef.current;
    if (cur && admin) {
      const next = fn(cur);
      setRemote(next);
      try {
        await pushDiff(cur, next);
        setSyncError(null);
        return null;
      } catch (e) {
        const m = (e as { message?: string })?.message ?? '';
        const msg = /^Fattura non emessa|già stata emessa/.test(m) ? m : 'Non sono riuscito a salvare le fatture su Supabase: riprova.';
        setSyncError(msg);
        setRemote(cur);
        return msg;
      }
    }
    if (live) { const msg = 'Le fatture non sono ancora arrivate da Supabase: riprova tra poco.'; setSyncError(msg); return msg; }
    setLocal((c) => fn(c));
    return null;
  };
  return { invoices, save, synced: remote !== null, syncError };
}
