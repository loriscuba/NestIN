import { useEffect, useRef, useState } from 'react';
import { subscribeTables, supabase, useCloud } from './cloud';
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAY, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from './data';
import { DEFAULT_MONTH, buildLines, invoiceNumber, monthOf, monthsToBill, periodLabel, type Invoice, type InvoiceLine } from './billing';
import type { BillingExtra, Course, Kid, MonthRange, Payer, SchoolBilling, SectionId } from './types';

/**
 * Avvisi di pagamento. P.E. Savona SRL emette la fattura solo dopo l'incasso:
 * da avvisare → avviso inviato → pagato → fattura emessa (entro il venerdì della settimana del pagamento).
 * L'avviso NON è una fattura: è la richiesta di pagamento con importo, causale, scadenza e IBAN.
 */

export type NoticeStatus = 'sent' | 'paid';
/** Stato di un bambino in un mese. */
export type BillState = 'todo' | 'sent' | 'paid' | 'invoiced';

export const BILL_STATE_META: Record<BillState, { label: string; cls: string }> = {
  todo: { label: 'Da avvisare', cls: 'navy-soft' },
  sent: { label: 'Avviso inviato', cls: 'warn' },
  paid: { label: 'Pagato · fattura da emettere', cls: 'ok' },
  invoiced: { label: 'Fattura emessa', cls: 'ok' }
};

export interface PaymentNotice {
  monthKey: string;
  monthLabel: string;
  kidId: number;
  kidName: string;
  sec: SectionId;
  payer: Payer;
  lines: InvoiceLine[];
  esente: number;
  bollo: number;
  total: number;
  /** AAAA-MM-GG */
  due: string;
  causale: string;
  status: NoticeStatus;
  sentAt: string;
  paidOn?: string;
  remindedAt?: string;
}

export const noticeKey = (monthKey: string, kidId: number): string => `${monthKey}:${kidId}`;

/** Causale del bonifico, es. "Corso Pingu's, saldo mese di novembre – Sofia Ricci". */
export function causaleOf(lines: InvoiceLine[], monthLabel: string, kidName: string): string {
  // "ottobre 2026 – gennaio 2027" (tranche) → "ottobre-gennaio"
  const mese = monthLabel.split(' – ').map((p) => p.split(' ')[0]).join('-');
  const corsi = lines.filter((l) => l.kind === 'corso').map((l) => l.label ?? l.desc.split(' – ')[0]);
  const extra = lines.filter((l) => l.kind === 'extra').map((l) => l.label ?? l.desc);
  const retta = lines.find((l) => l.kind === 'retta');
  if (!retta && !corsi.length && extra.length) return `${extra.join(', ')} – ${kidName}`;
  const what = retta
    ? `Retta${corsi.length ? ` e ${corsi.length === 1 ? corsi[0] : 'corsi'}` : ''}`
    : corsi.length === 1 ? corsi[0] : corsi.length ? 'Corsi' : 'Retta';
  return `${what}${extra.length ? ` + ${extra.join(', ')}` : ''}, saldo ${mese.includes('-') ? 'mesi' : 'mese'} di ${mese} – ${kidName}`;
}

export interface NoticeOptions {
  /** Prestazioni una tantum e voci manuali: entrano quelle del mese assegnate al bambino */
  extras?: BillingExtra[];
  /** Tranche di pagamento del bambino (una fattura per più mesi) */
  ranges?: MonthRange[];
}

/** Righe del mese per un bambino: retta e corsi (di tutti i mesi della tranche, o nessuno se già pagati) + prestazioni una tantum. */
export function billLines(monthKey: string, kid: Kid, courseIds: number[], courses: Course[], school: SchoolBilling, opts: NoticeOptions = {}) {
  const months = monthsToBill(monthKey, opts.ranges);
  const mine = (opts.extras ?? []).filter((x) => x.monthKey === monthKey && x.kidIds.includes(kid.id));
  return { ...buildLines(kid, courseIds, courses, school, months, mine), monthLabel: periodLabel(months.length ? months : [monthKey]) };
}

/** Avviso del mese per un bambino: stesse righe e regole (bollo, esenzione) della fattura. */
export function buildNotice(monthKey: string, kid: Kid, courseIds: number[], courses: Course[], payer: Payer, school: SchoolBilling, sentAt: string, opts: NoticeOptions = {}): PaymentNotice {
  const m = monthOf(monthKey);
  const { lines, esente, bollo, total, monthLabel } = billLines(monthKey, kid, courseIds, courses, school, opts);
  return {
    monthKey, monthLabel, kidId: kid.id, kidName: kid.name, sec: kid.sec, payer, lines, esente, bollo, total,
    due: `${m.key}-${String(school.dueDay).padStart(2, '0')}`, causale: causaleOf(lines, monthLabel, kid.name),
    status: 'sent', sentAt
  };
}

/** Fattura da un avviso pagato: righe e totale sono quelli pagati, numero e data quelli di emissione. */
export function invoiceFromNotice(n: PaymentNotice, seq: number, school: SchoolBilling, date: string): Invoice {
  return {
    seq, number: invoiceNumber(seq, school), date, due: n.due, paidOn: n.paidOn, monthKey: n.monthKey, monthLabel: n.monthLabel,
    kidId: n.kidId, kidName: n.kidName, sec: n.sec, payer: n.payer, lines: n.lines, esente: n.esente, bollo: n.bollo, total: n.total
  };
}

const isoDay = (iso: string): number => { const d = new Date(`${iso}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d; };
const addDays = (iso: string, n: number): string => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Entro quando emettere la fattura: il venerdì della settimana del pagamento (sabato/domenica → venerdì dopo). */
export const invoiceDeadline = (paidOn: string): string => { const w = isoDay(paidOn); return addDays(paidOn, w <= 5 ? 5 - w : 12 - w); };

/** Stato di un bambino nel mese, unendo avvisi e fatture. */
export function billState(monthKey: string, kidId: number, notices: Record<string, PaymentNotice>, invoices: Record<string, Invoice[]>): BillState {
  if (invoices[monthKey]?.some((i) => i.kidId === kidId)) return 'invoiced';
  const n = notices[noticeKey(monthKey, kidId)];
  return n ? n.status : 'todo';
}

/** Demo senza server: il mese in corso avvisato a tutti, pagati quelli di INITIAL_PAY (settembre è già fatturato). */
const DEMO_NOTICES: PaymentNotice[] = INITIAL_KIDS.map((k) => {
  const n = buildNotice(DEFAULT_MONTH, k, INITIAL_ENROLLMENTS[k.id] ?? [], INITIAL_COURSES, INITIAL_PAYERS[k.id], SCHOOL_BILLING_DEFAULT, `${DEFAULT_MONTH}-01T08:00:00Z`);
  return INITIAL_PAY[k.id] === 'paid' ? { ...n, status: 'paid' as const, paidOn: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }) } : n;
});

const toMap = (list: PaymentNotice[]): Record<string, PaymentNotice> => Object.fromEntries(list.map((n) => [noticeKey(n.monthKey, n.kidId), n]));

interface Row { month_key: string; kid_id: number; status: NoticeStatus; total: number; due: string; data: PaymentNotice; sent_at: string; paid_on: string | null; reminded_at: string | null }
const fromRow = (r: Row): PaymentNotice => ({
  ...r.data, monthKey: r.month_key, kidId: r.kid_id, status: r.status, due: r.due, total: Number(r.total),
  sentAt: r.sent_at, paidOn: r.paid_on ?? undefined, remindedAt: r.reminded_at ?? undefined
});

/** Messaggio in italiano dal database (i trigger scrivono già in italiano). */
const dbMsg = (e: { message?: string } | null, fallback: string): string =>
  e?.message && /[àèéìòù]|fattura|avviso/i.test(e.message) ? e.message : fallback;

/**
 * Avvisi di pagamento condivisi tra NestIN e NestApp. Collegati: su Supabase (RLS: personale con
 * Fatturazione/Rette/Bambini, la famiglia solo i propri se Rette è visibile in NestApp), in tempo reale.
 * Demo senza server: in memoria. Nel browser non si salva niente.
 * `read`: il personale collegato può leggerli (per la famiglia basta il login).
 */
export function usePaymentNotices(read?: boolean) {
  const cloud = useCloud();
  const live = !!supabase && ((cloud.role === 'staff' && !!read) || cloud.role === 'family');
  const [local, setLocal] = useState<Record<string, PaymentNotice>>(() => toMap(DEMO_NOTICES));
  const [remote, setRemote] = useState<Record<string, PaymentNotice> | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const reload = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!live) { setRemote(null); return; }
    let alive = true;
    const fetchAll = async () => {
      const { data, error } = await supabase!.from('payment_notices')
        .select('month_key, kid_id, status, total, due, data, sent_at, paid_on, reminded_at').order('month_key');
      if (!alive) return;
      if (error) { setSyncError('Supabase non risponde: non riesco a leggere gli avvisi di pagamento. Riprova tra poco.'); return; }
      setRemote(toMap((data as Row[]).map(fromRow)));
      setSyncError(null);
    };
    reload.current = fetchAll;
    void fetchAll();
    const off = subscribeTables('payment-notices', ['payment_notices'], () => void fetchAll());
    return () => { alive = false; off(); };
  }, [live, cloud.userId]);

  const notices = live ? remote ?? {} : local;

  /** Esegue una scrittura su Supabase e rilegge; restituisce un errore in italiano o null. */
  const write = async (p: PromiseLike<{ error: { message?: string } | null }>, what: string): Promise<string | null> => {
    const { error } = await p;
    await reload.current();
    const msg = error ? dbMsg(error, `Non sono riuscito a salvare ${what} su Supabase: forse il tuo ruolo non ha questa sezione.`) : null;
    setSyncError(msg);
    return msg;
  };

  /** Crea (invia) gli avvisi. */
  const create = async (list: PaymentNotice[]): Promise<string | null> => {
    if (!list.length) return null;
    if (!live) { setLocal((c) => ({ ...c, ...toMap(list) })); return null; }
    return write(supabase!.from('payment_notices').insert(list.map((n) => ({
      month_key: n.monthKey, kid_id: n.kidId, status: 'sent', total: n.total, due: n.due, data: n
    }))), 'gli avvisi');
  };

  /** Segna pagati (paidOn = data dell'incasso) o riporta ad avviso inviato (paidOn null). */
  const setPaid = async (monthKey: string, kidIds: number[], paidOn: string | null): Promise<string | null> => {
    if (!kidIds.length) return null;
    if (!live) {
      setLocal((c) => {
        const next = { ...c };
        for (const id of kidIds) {
          const k = noticeKey(monthKey, id);
          if (next[k]) next[k] = { ...next[k], status: paidOn ? 'paid' : 'sent', paidOn: paidOn ?? undefined };
        }
        return next;
      });
      return null;
    }
    return write(supabase!.from('payment_notices').update({ status: paidOn ? 'paid' : 'sent', paid_on: paidOn })
      .eq('month_key', monthKey).in('kid_id', kidIds), paidOn ? 'il pagamento' : 'lo stato');
  };

  /** Toglie avvisi non ancora pagati (es. importo sbagliato: si ricrea). */
  const remove = async (monthKey: string, kidIds: number[]): Promise<string | null> => {
    if (!kidIds.length) return null;
    if (!live) {
      setLocal((c) => { const next = { ...c }; for (const id of kidIds) if (next[noticeKey(monthKey, id)]?.status === 'sent') delete next[noticeKey(monthKey, id)]; return next; });
      return null;
    }
    return write(supabase!.from('payment_notices').delete().eq('month_key', monthKey).eq('status', 'sent').in('kid_id', kidIds), 'gli avvisi');
  };

  /** Promemoria di pagamento (per ora segnato, non spedito). */
  const remind = async (monthKey: string, kidIds: number[]): Promise<string | null> => {
    if (!kidIds.length) return null;
    const now = new Date().toISOString();
    if (!live) {
      setLocal((c) => { const next = { ...c }; for (const id of kidIds) { const k = noticeKey(monthKey, id); if (next[k]) next[k] = { ...next[k], remindedAt: now }; } return next; });
      return null;
    }
    return write(supabase!.from('payment_notices').update({ reminded_at: now }).eq('month_key', monthKey).in('kid_id', kidIds), 'i promemoria');
  };

  return { notices, create, setPaid, remove, remind, synced: !live || remote !== null, syncError };
}
