import { jsPDF } from 'jspdf';
import { SCHOOL_BILLING_DEFAULT, SECTIONS } from './data';
import type { SchoolBilling } from './types';
import { cap, itDate, type Invoice } from './billing';
import type { PaymentNotice } from './payments';
import { saveFile } from './fileSave';

/**
 * PDF della fattura (copia di cortesia), usato sia da NestIN sia da NestApp.
 * Si importa a parte (`@nestin/shared/invoicePdf`) così jsPDF si carica solo quando serve.
 */

/* -------------------------------------------------- valori sicuri
 * jsPDF.text lancia "Invalid arguments passed to jsPDF.text" se riceve undefined/null:
 * i dati veri (Supabase) hanno spesso campi vuoti, per esempio il genitore non inserito.
 * Ogni testo passa da `str`, ogni importo da `num`, ogni data da `day`. */

/** Testo sicuro: undefined/null/NaN → "" */
const str = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' && !Number.isFinite(v)) return '';
  return String(v);
};
/** Importo sicuro: non numerico → 0 */
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const money = (v: unknown): string => num(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** Data AAAA-MM-GG → GG/MM/AAAA, "—" se manca */
const day = (v: unknown): string => (str(v) ? itDate(str(v)) : '—');
const capS = (v: unknown): string => (str(v) ? cap(str(v)) : '—');
const or = (v: unknown, fallback: string): string => str(v).trim() || fallback;
const sectionName = (sec: unknown): string => (str(sec) ? or(SECTIONS[str(sec) as keyof typeof SECTIONS]?.name, str(sec)) : '—');
const linesOf = (v: unknown): { kind?: string; desc?: unknown; hours?: unknown; amount?: unknown }[] =>
  Array.isArray(v) ? v.filter((l) => l && typeof l === 'object') : [];
/** Riga "CAP Città (PR)" senza pezzi vuoti */
const placeLine = (p: Record<string, unknown>): string =>
  [str(p.cap), str(p.city), str(p.prov) ? `(${str(p.prov)})` : ''].filter(Boolean).join(' ');
/** Dati della scuola mai vuoti */
const schoolOf = (s: SchoolBilling | undefined): SchoolBilling => {
  const out = { ...SCHOOL_BILLING_DEFAULT } as Record<string, unknown>;
  for (const [k, v] of Object.entries(s ?? {})) if (v !== undefined && v !== null) out[k] = v;
  return out as unknown as SchoolBilling;
};

/** doc.text con argomenti sempre validi (stringa o elenco di stringhe, coordinate numeriche). */
function put(doc: jsPDF, v: unknown, x: number, y: number, opts?: Parameters<jsPDF['text']>[3]) {
  const t = Array.isArray(v) ? v.map(str) : str(v);
  doc.text(t, num(x), num(y), opts);
}
const NAVY: [number, number, number] = [23, 48, 94];
const SUN: [number, number, number] = [244, 196, 48];
const MUTED: [number, number, number] = [91, 82, 71];

/* ------------------------------------------------------------------ PDF */

function drawInvoice(doc: jsPDF, inv: Invoice, school: SchoolBilling) {
  const s = schoolOf(school);
  const payer = (inv.payer ?? {}) as unknown as Record<string, unknown>;
  const kid = or(inv.kidName, '—');
  const number = or(inv.number, '—');
  const lines = linesOf(inv.lines);
  const W = 210;
  const L = 18;
  const R = W - 18;

  // Intestazione
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor(...SUN);
  doc.rect(0, 34, W, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  put(doc, s.ragioneSociale, L, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  put(doc, `${s.address} · ${s.cap} ${s.city} (${s.prov})`, L, 22);
  put(doc, `P. IVA ${s.piva} · C.F. ${s.cf}`, L, 27.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  put(doc, 'FATTURA', R, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  put(doc, `N. ${number}`, R, 22, { align: 'right' });
  put(doc, `del ${day(inv.date)}`, R, 27.5, { align: 'right' });

  // Destinatario e riferimento bambino
  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  put(doc, 'INTESTATARIO', L, 50);
  put(doc, 'RIFERIMENTO', 118, 50);
  doc.setTextColor(...NAVY);
  doc.setFontSize(11);
  put(doc, or(payer.name, `Famiglia di ${kid}`), L, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  put(doc, str(payer.cf) ? `C.F. ${str(payer.cf)}` : '', L, 63);
  put(doc, payer.address, L, 68.5);
  put(doc, placeLine(payer), L, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  put(doc, kid, 118, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  put(doc, `Sezione ${sectionName(inv.sec)}`, 118, 63);
  put(doc, `Periodo: ${capS(inv.monthLabel)}`, 118, 68.5);
  put(doc, inv.paidOn ? `Pagata il ${day(inv.paidOn)}` : `Scadenza: ${day(inv.due)}`, 118, 74);

  // Tabella righe
  let y = 90;
  doc.setFillColor(248, 244, 236);
  doc.rect(L, y - 6, R - L, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  put(doc, 'Descrizione', L + 3, y);
  put(doc, 'Ore/sett.', 140, y, { align: 'right' });
  put(doc, 'Importo', R - 3, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  y += 10;
  for (const l of lines) {
    const desc = doc.splitTextToSize(str(l.desc), 100) as string[];
    put(doc, str(desc[0]) + (desc.length > 1 ? '…' : ''), L + 3, y);
    if (l.hours !== undefined && l.hours !== null && str(l.hours)) put(doc, str(l.hours).replace('.', ','), 140, y, { align: 'right' });
    put(doc, `€ ${money(l.amount)}`, R - 3, y, { align: 'right' });
    doc.setDrawColor(239, 231, 216);
    doc.line(L, y + 3.5, R, y + 3.5);
    y += 10;
  }

  // Totali
  y += 4;
  const tot = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    put(doc, label, 140, y, { align: 'right' });
    put(doc, value, R - 3, y, { align: 'right' });
    y += 7;
  };
  doc.setFontSize(10);
  tot('Totale esente IVA (N4)', `€ ${money(inv.esente)}`);
  const recupero = lines.find((l) => l.kind === 'bollo');
  if (recupero) tot('Recupero bollo (N1)', `€ ${money(recupero.amount)}`);
  y += 2;
  doc.setFillColor(...SUN);
  doc.roundedRect(96, y - 6.5, R - 96, 11, 2, 2, 'F');
  doc.setFontSize(12);
  tot(inv.paidOn ? 'Totale pagato' : 'Totale da pagare', `€ ${money(inv.total)}`, true);

  // Pagamento e note
  y += 10;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...MUTED);
  put(doc, 'PAGAMENTO', L, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...NAVY);
  doc.setFontSize(10);
  if (inv.paidOn) {
    put(doc, `Pagata con bonifico il ${day(inv.paidOn)} · IBAN ${str(s.iban)}`, L, y + 6);
    put(doc, `Rif.: Fattura ${number} – ${kid}`, L, y + 11.5);
  } else {
    put(doc, `Bonifico entro il ${day(inv.due)} · IBAN ${str(s.iban)}`, L, y + 6);
    put(doc, `Causale: Fattura ${number} – ${kid}`, L, y + 11.5);
  }

  y += 24;
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  const notes = [
    'Operazione esente IVA ai sensi dell\'art. 10 n. 20 DPR 633/72.',
    num(inv.bollo) ? `Imposta di bollo di € ${money(inv.bollo)} assolta in modo virtuale.` : '',
    'Le rette sono detraibili nella dichiarazione dei redditi se pagate con strumenti tracciabili.',
    'Copia di cortesia: la fattura elettronica è trasmessa tramite il Sistema di Interscambio (SdI).'
  ].filter(Boolean);
  notes.forEach((n, i) => put(doc, n, L, y + i * 4.6));

  doc.setFontSize(8);
  put(doc, `${s.ragioneSociale} · documento generato con NestIN`, W / 2, 287, { align: 'center' });
}

/** Un unico PDF con una pagina per fattura. */
export function invoicesPdf(invoices: Invoice[], s: SchoolBilling): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  invoices.forEach((inv, i) => {
    if (i > 0) doc.addPage();
    drawInvoice(doc, inv ?? ({} as Invoice), s);
  });
  return doc.output('blob');
}

export const fileBase = (inv: Invoice): string =>
  `Fattura_${or(inv?.number, 'senza_numero').replace(/\//g, '-')}_${or(inv?.kidName, 'bambino').replace(/\s+/g, '_')}`;


/* ------------------------------------------------- avviso di pagamento */

/** Avviso di pagamento: richiesta di pagamento, NON fattura (la fattura si emette dopo l'incasso). */
function drawNotice(doc: jsPDF, n: PaymentNotice, school: SchoolBilling) {
  const s = schoolOf(school);
  const payer = (n.payer ?? {}) as unknown as Record<string, unknown>;
  const kid = or(n.kidName, '—');
  const lines = linesOf(n.lines);
  const W = 210;
  const L = 18;
  const R = W - 18;

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor(...SUN);
  doc.rect(0, 34, W, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  put(doc, s.ragioneSociale, L, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  put(doc, `${s.address} · ${s.cap} ${s.city} (${s.prov})`, L, 22);
  put(doc, `P. IVA ${s.piva} · C.F. ${s.cf}`, L, 27.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  put(doc, 'AVVISO DI PAGAMENTO', R, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  put(doc, capS(n.monthLabel), R, 22, { align: 'right' });
  put(doc, 'Non è una fattura', R, 27.5, { align: 'right' });

  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  put(doc, 'PER', L, 50);
  put(doc, 'RIFERIMENTO', 118, 50);
  doc.setTextColor(...NAVY);
  doc.setFontSize(11);
  put(doc, or(payer.name, `Famiglia di ${kid}`), L, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (str(payer.address)) {
    put(doc, payer.address, L, 63);
    put(doc, placeLine(payer), L, 68.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  put(doc, kid, 118, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  put(doc, `Sezione ${sectionName(n.sec)}`, 118, 63);
  put(doc, `Periodo: ${capS(n.monthLabel)}`, 118, 68.5);

  let y = 86;
  doc.setFillColor(248, 244, 236);
  doc.rect(L, y - 6, R - L, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  put(doc, 'Descrizione', L + 3, y);
  put(doc, 'Importo', R - 3, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  y += 10;
  for (const l of lines) {
    const desc = doc.splitTextToSize(str(l.desc), 130) as string[];
    put(doc, str(desc[0]) + (desc.length > 1 ? '…' : ''), L + 3, y);
    put(doc, `€ ${money(l.amount)}`, R - 3, y, { align: 'right' });
    doc.setDrawColor(239, 231, 216);
    doc.line(L, y + 3.5, R, y + 3.5);
    y += 10;
  }
  y += 4;
  doc.setFillColor(...SUN);
  doc.roundedRect(96, y - 6.5, R - 96, 11, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  put(doc, 'Importo da pagare', 140, y, { align: 'right' });
  put(doc, `€ ${money(n.total)}`, R - 3, y, { align: 'right' });

  // Riquadro con i dati del bonifico
  y += 16;
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.roundedRect(L, y, R - L, 46, 3, 3, 'S');
  doc.setLineWidth(0.2);
  const row = (label: string, value: string, yy: number, bold = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    put(doc, label, L + 6, yy);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(11);
    doc.setTextColor(...NAVY);
    const v = doc.splitTextToSize(str(value) || '—', R - L - 52) as string[];
    put(doc, v, L + 44, yy);
  };
  row('BONIFICO A', s.ragioneSociale, y + 9);
  row('IBAN', str(s.iban), y + 17, true);
  row('IMPORTO', `€ ${money(n.total)}`, y + 25, true);
  row('SCADENZA', day(n.due), y + 33, true);
  row('CAUSALE', str(n.causale), y + 41);

  y += 60;
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const notes = [
    'Questo documento NON è una fattura: è la richiesta di pagamento del mese.',
    'La fattura sarà emessa dopo il ricevimento del pagamento e la troverete nell\'app NestApp (sezione Rette).',
    'Indicate la causale così com\'è scritta, per collegare subito il bonifico al vostro avviso.',
    'Le rette sono detraibili nella dichiarazione dei redditi se pagate con strumenti tracciabili.'
  ];
  notes.forEach((t, i) => put(doc, t, L, y + i * 5));

  doc.setFontSize(8);
  put(doc, `${s.ragioneSociale} · avviso generato con NestIN`, W / 2, 287, { align: 'center' });
}

/** Un unico PDF con una pagina per avviso. */
export function noticesPdf(notices: PaymentNotice[], s: SchoolBilling): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  notices.forEach((n, i) => {
    if (i > 0) doc.addPage();
    drawNotice(doc, n ?? ({} as PaymentNotice), s);
  });
  return doc.output('blob');
}

export const noticeFileBase = (n: PaymentNotice): string =>
  `Avviso_pagamento_${or(n?.monthKey, 'mese')}_${or(n?.kidName, 'bambino').replace(/\s+/g, '_')}`;

/* -------------------------------------------------------------- download */

/** Salva il file: da PC scarica, su iPhone (anche app installata) usa la condivisione di iOS. */
export function download(blob: Blob, name: string): Promise<void> {
  return saveFile(blob, name);
}
