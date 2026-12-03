import { useEffect, useState } from 'react';
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from './data';
import { buildInvoices, type Invoice } from './billing';

/**
 * Fatture emesse dalla segreteria (AAAA-MM → fatture), condivise tra NestIN e NestApp.
 *
 * Finché non c'è un backend sono salvate in localStorage: le due app, aperte nello stesso
 * browser e sullo stesso indirizzo (es. GitHub Pages), leggono le stesse fatture e si
 * aggiornano subito quando l'altra scheda le cambia (evento `storage`).
 */
const KEY = 'nestin.invoices.v1';

/** Mese precedente già fatturato all'avvio della demo (settembre, numeri 2026/001…). */
export const INITIAL_ISSUED: Record<string, Invoice[]> = {
  '2026-09': buildInvoices('2026-09', INITIAL_KIDS, INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT, 1)
};

const load = (): Record<string, Invoice[]> => {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return INITIAL_ISSUED;
};

export function useIssuedInvoices() {
  const [invoices, setInvoices] = useState<Record<string, Invoice[]>>(load);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setInvoices(load()); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const save = (fn: (cur: Record<string, Invoice[]>) => Record<string, Invoice[]>) =>
    setInvoices((cur) => {
      const next = fn(cur);
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  return { invoices, save };
}
