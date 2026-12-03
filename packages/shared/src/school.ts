import { useEffect, useState } from 'react';
import { SCHOOL_BILLING_DEFAULT } from './data';
import type { SchoolBilling } from './types';
import { isAdmin, isLive, subscribeTables, supabase, useCloud } from './cloud';

/**
 * Dati di chi emette le fatture (cedente/prestatore). Salvati in localStorage così
 * restano dopo il ricaricamento e NestApp usa gli stessi dati nei PDF delle famiglie.
 */
const KEY = 'nestin.school.v1';

/** Valori ancora di esempio: il gestionale li accetterebbe, ma in fattura sarebbero sbagliati. */
export const PLACEHOLDER_ADDRESS = 'Indirizzo da completare';
export const PLACEHOLDER_IBAN = 'IT60X0542811101000000123456';

export const loadSchool = (): SchoolBilling => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s: SchoolBilling = { ...SCHOOL_BILLING_DEFAULT, ...JSON.parse(raw) };
      // Valori segnaposto di una versione precedente: si prendono quelli veri.
      if (s.address === PLACEHOLDER_ADDRESS) s.address = SCHOOL_BILLING_DEFAULT.address;
      if (s.iban === PLACEHOLDER_IBAN) s.iban = SCHOOL_BILLING_DEFAULT.iban;
      return s;
    }
  } catch { /* ignore */ }
  return SCHOOL_BILLING_DEFAULT;
};

/** Dati di chi fattura: da Supabase quando si è collegati (li modifica solo il gestore), altrimenti dal browser. */
export function useSchoolBilling() {
  const cloud = useCloud();
  const live = isLive(cloud);
  const [school, setState] = useState<SchoolBilling>(loadSchool);
  const writeLocal = (s: SchoolBilling) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } };
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setState(loadSchool()); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  useEffect(() => {
    if (!live || !supabase) return;
    let alive = true;
    const fetchOne = async () => {
      const { data } = await supabase!.from('school_settings').select('data').eq('id', 1).maybeSingle();
      if (!alive || !data) return;
      const s: SchoolBilling = { ...SCHOOL_BILLING_DEFAULT, ...(data.data as Partial<SchoolBilling>) };
      setState(s);
      if (isAdmin(cloud)) writeLocal(s);
    };
    void fetchOne();
    const off = subscribeTables('school', ['school_settings'], () => void fetchOne());
    return () => { alive = false; off(); };
  }, [live, cloud.role, cloud.staffRole, cloud.userId]);
  const setSchool = (s: SchoolBilling) => {
    setState(s);
    writeLocal(s);
    if (isAdmin(cloud) && supabase) {
      void supabase.from('school_settings').upsert({ id: 1, data: s, updated_at: new Date().toISOString() });
    }
  };
  return { school, setSchool };
}

/** Partita IVA italiana: 11 cifre con cifra di controllo. */
export function validPiva(p: string): boolean {
  if (!/^\d{11}$/.test(p)) return false;
  let s = 0;
  for (let i = 0; i < 10; i++) {
    let d = Number(p[i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    s += d;
  }
  return (10 - (s % 10)) % 10 === Number(p[10]);
}

/** Controlli prima di scaricare gli XML per il Portale Azienda / SdI. */
export function schoolIssues(s: SchoolBilling): string[] {
  const out: string[] = [];
  if (!validPiva(s.piva)) out.push('La partita IVA non è valida (servono 11 cifre corrette).');
  if (!/^(\d{11}|[A-Z0-9]{16})$/i.test(s.cf)) out.push('Il codice fiscale deve avere 11 cifre (società) o 16 caratteri.');
  if (!s.ragioneSociale.trim()) out.push('Manca la ragione sociale.');
  if (!s.address.trim() || s.address === PLACEHOLDER_ADDRESS || /esempio/i.test(s.address)) out.push("Manca l'indirizzo della sede legale.");
  if (!/^\d{5}$/.test(s.cap)) out.push('Il CAP deve avere 5 cifre.');
  if (!/^[A-Z]{2}$/i.test(s.prov)) out.push('La provincia va scritta con la sigla di 2 lettere (es. SV).');
  if (s.iban.replace(/\s/g, '') === PLACEHOLDER_IBAN) out.push("L'IBAN è ancora quello di esempio.");
  if (!/^\/?[A-Za-z0-9]*$/.test(s.numSuffix ?? '')) out.push('Il sezionale dopo il numero può contenere solo lettere, cifre e una barra (es. /00).');
  return out;
}
