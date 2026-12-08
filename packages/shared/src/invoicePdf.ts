import { jsPDF } from 'jspdf';
import { SCHOOL_BILLING_DEFAULT, SECTIONS } from './data';
import type { SchoolBilling } from './types';
import { BOLLO_RIF, ESENZIONE_RIF, cap, itDate, type Invoice } from './billing';
import { INVOICE_LOGO_JPEG } from './invoiceLogo';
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

/*
 * Fattura nello stesso formato del gestionale di P.E. Savona SRL (A4, misure in punti):
 * logo e dati dell'emittente in alto, barre grigie Intestatario/Destinatario, tabella documento
 * (Tipo, Data, Numero, P. IVA, C.F., N. Fogli), 22 righe a righe alterne grigie in Courier,
 * riepilogo per natura IVA con Totale/Bollo/Netto a pagare, pagamento e sedi a piè di pagina.
 */
const GRAY_BAR = 153; // barre Intestatario/Destinatario (0.6)
const GRAY_ROW = 230; // intestazioni e righe alterne (0.9)
const ROWS = 22;
const ROW_H = 14.75;
/** Colonne della tabella righe: Descrizione, Qta, Prezzo unitario, Sconto, % IVA, Importo */
const COLS = [28.1, 300.1, 345, 419.3, 450.6, 478.7, 566.6];
/** Colonne della tabella documento */
const DCOLS = [28.1, 195, 274.5, 328.7, 419.3, 532.8, 566.8];
/** Colonne del riepilogo: Altre operazioni, Imponibile, Aliq.IVA, Imposta, Totale Documento */
const RCOLS = [28.1, 308.6, 371.1, 416.6, 478.7, 566.6];

/** 1234.5 → "1234,50" (con `dec` decimali), come il gestionale. */
const fmt = (v: unknown, dec = 2): string => num(v).toFixed(dec).replace('.', ',');
const upper = (v: unknown): string => str(v).toLocaleUpperCase('it-IT');

interface Row { desc: string; qty?: string; price?: string; sconto?: string; iva?: string; amount?: string }

/** Righe come le stampa il gestionale: codice articolo con gli importi, poi la descrizione su una riga a sé. */
function invoiceRows(doc: jsPDF, inv: Invoice, s: SchoolBilling): Row[] {
  const rows: Row[] = [];
  const code = or(s.lineCode, 'PRESTAZIONE');
  for (const l of linesOf(inv.lines)) {
    if (l.kind === 'bollo') {
      rows.push({ desc: 'Imposta di bollo', iva: '0', amount: fmt(l.amount) });
      continue;
    }
    rows.push({ desc: code, qty: fmt(1, 3), price: fmt(l.amount, 3), sconto: fmt(0), iva: '0', amount: fmt(l.amount) });
    doc.setFont('courier', 'normal');
    doc.setFontSize(7);
    for (const t of doc.splitTextToSize(upper(l.desc), COLS[1] - COLS[0] - 8) as string[]) if (str(t).trim()) rows.push({ desc: str(t) });
  }
  rows.push({ desc: '' }, { desc: 'Tipo documento TD01 - Fattura' });
  return rows;
}

function cellBox(doc: jsPDF, xs: number[], top: number, h: number, fill?: number) {
  if (fill !== undefined) {
    doc.setFillColor(fill, fill, fill);
    doc.rect(xs[0], top, xs[xs.length - 1] - xs[0], h, 'F');
  }
  doc.rect(xs[0], top, xs[xs.length - 1] - xs[0], h, 'S');
  for (const x of xs.slice(1, -1)) doc.line(x, top, x, top + h);
}

function drawInvoicePage(doc: jsPDF, inv: Invoice, s: SchoolBilling, rows: Row[], page: number, pages: number) {
  const payer = (inv.payer ?? {}) as unknown as Record<string, unknown>;
  const last = page === pages;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);

  // Logo e dati dell'emittente
  try { doc.addImage(INVOICE_LOGO_JPEG, 'JPEG', 30.8, 14, 169.5, 84.75); } catch { /* logo facoltativo */ }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  put(doc, upper(s.ragioneSociale), 214.8, 27.5);
  doc.setFontSize(8);
  put(doc, `Codice Fiscale: ${str(s.cf)} | Partita IVA: ${str(s.piva)}`, 214.8, 41);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  put(doc, s.address, 214.8, 53.5);
  put(doc, `${str(s.cap)} - ${upper(s.city)}${str(s.prov) ? ` (${upper(s.prov)})` : ''}`, 214.8, 65.5);

  // Intestatario e Destinatario (stessi dati: il genitore che paga)
  const party = (x: number, w: number, label: string) => {
    doc.setFillColor(GRAY_BAR, GRAY_BAR, GRAY_BAR);
    doc.rect(x, 122.4, w, 14.7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    put(doc, label, x + 5, 132.2);
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);
    put(doc, or(payer.name, `Famiglia di ${or(inv.kidName, '—')}`), x + 4.6, 152);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    put(doc, payer.address, x + 5.2, 162.5);
    const place = `${str(payer.cap)}${str(payer.cap) && str(payer.city) ? ' - ' : ''}${str(payer.city)}${str(payer.prov) ? ` (${str(payer.prov)})` : ''}`;
    put(doc, place, x + 5.2, 173);
  };
  party(28.1, 263.5, 'Intestatario:');
  party(297.2, 269.4, 'Destinatario:');

  // Tabella del documento
  cellBox(doc, DCOLS, 209.5, 12.4, GRAY_ROW);
  cellBox(doc, DCOLS, 221.9, 14.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  ['Tipo documento', 'Data Documento', 'N. Documento', 'Partita IVA', 'Codice Fiscale', 'N. Fogli'].forEach((t, i) => put(doc, t, DCOLS[i] + 2.8, 218));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  put(doc, 'Fattura', 30.9, 231.5);
  doc.setFont('helvetica', 'normal');
  const mid = (i: number) => (DCOLS[i] + DCOLS[i + 1]) / 2;
  put(doc, day(inv.date), mid(1), 232.5, { align: 'center' });
  put(doc, or(inv.number, '---'), mid(2), 232.5, { align: 'center' });
  put(doc, upper(payer.piva), mid(3), 232.5, { align: 'center' });
  put(doc, upper(payer.cf), mid(4), 232.5, { align: 'center' });
  put(doc, `${page}/${pages}`, mid(5), 232.5, { align: 'center' });

  // Righe
  const top = 251.5;
  cellBox(doc, COLS, top, 12.4, GRAY_ROW);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  ['Descrizione', 'Qta', 'Prezzo unitario', 'Sconto', '% IVA', 'Importo'].forEach((t, i) => put(doc, t, (COLS[i] + COLS[i + 1]) / 2, 260, { align: 'center' }));
  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  for (let i = 0; i < ROWS; i++) {
    const y = top + 12.4 + i * ROW_H;
    cellBox(doc, COLS, y, ROW_H, i % 2 === 1 ? GRAY_ROW : undefined);
    const r = rows[i];
    if (!r) continue;
    const by = y + 9.9;
    put(doc, r.desc, 32.7, by);
    const right = (v: string | undefined, col: number) => { if (v) put(doc, v, COLS[col + 1] - 4.4, by, { align: 'right' }); };
    right(r.qty, 1); right(r.price, 2); right(r.sconto, 3); right(r.iva, 4); right(r.amount, 5);
  }

  // Riepilogo e totali (solo sull'ultimo foglio)
  const ry = 598.6;
  cellBox(doc, RCOLS, ry, 14.7);
  for (let i = 0; i < 3; i++) cellBox(doc, RCOLS.slice(0, 5), ry + 14.7 * (i + 1), 14.7);
  doc.rect(RCOLS[4], ry + 14.7, RCOLS[5] - RCOLS[4], 14.7, 'S');
  doc.rect(RCOLS[4], ry + 29.4, RCOLS[5] - RCOLS[4], 29.4, 'S');
  doc.rect(RCOLS[4], ry + 58.8, RCOLS[5] - RCOLS[4], 29.4, 'S');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  ['Altre operazioni', 'Imponibile', 'Aliq.IVA', 'Imposta', 'Totale Documento'].forEach((t, i) => put(doc, t, RCOLS[i] + 2.8, ry + 9.6));
  doc.setFontSize(7);
  put(doc, 'Bollo', 483.3, ry + 39.3);
  doc.setFontSize(8);
  put(doc, 'Netto a pagare', 481.6, ry + 66);
  put(doc, '€', 562.1, ry + 66, { align: 'right' });
  if (last) {
    const lines = linesOf(inv.lines) as { natura?: string; amount?: unknown }[];
    const sum = (n: string) => lines.filter((l) => l.natura === n).reduce((a, l) => a + num(l.amount), 0);
    const groups = ([['N4', ESENZIONE_RIF], ['N1', BOLLO_RIF]] as const).filter(([n]) => sum(n) > 0);
    groups.forEach(([n, rif], i) => {
      const by = ry + 14.7 * (i + 1) + 9.9;
      doc.setFont('courier', 'normal');
      doc.setFontSize(7);
      put(doc, rif, 32.7, by);
      doc.setFontSize(8);
      put(doc, fmt(sum(n)), RCOLS[1] - 4.4, by, { align: 'right' });
      put(doc, fmt(sum(n)), RCOLS[2] - 4.9, by, { align: 'right' });
    });
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    put(doc, fmt(inv.total), 561.8, ry + 25.2, { align: 'right' });
    doc.setFont('courier', 'normal');
    put(doc, fmt(inv.bollo), 561.8, ry + 54.6, { align: 'right' });
    doc.setFont('courier', 'bold');
    put(doc, fmt(inv.total), 561.8, ry + 81.9, { align: 'right' });
  }

  // Pagamento
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  put(doc, 'Modalità di pagamento:', 30.9, 699.8);
  put(doc, 'Pagamento presso:', 210.4, 699.8);
  put(doc, 'IBAN:', 390, 699.8);
  doc.setFont('helvetica', 'normal');
  put(doc, or(s.payMethod, 'Bonifico'), 32.7, 715);
  put(doc, s.payAt, 212.2, 715);
  put(doc, upper(s.iban).replace(/\s/g, ''), 391.8, 715);

  // Sedi a piè di pagina
  str(s.footerText).split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 6).forEach((t, i) => put(doc, t, 32.7, 753.6 + i * 10.6));
}

function drawInvoice(doc: jsPDF, inv: Invoice, school: SchoolBilling, first: boolean) {
  const s = schoolOf(school);
  const rows = invoiceRows(doc, inv, s);
  const pages = Math.max(1, Math.ceil(rows.length / ROWS));
  for (let p = 1; p <= pages; p++) {
    if (!first || p > 1) doc.addPage('a4', 'portrait');
    drawInvoicePage(doc, inv, s, rows.slice((p - 1) * ROWS, p * ROWS), p, pages);
  }
}

/** Un unico PDF con le fatture una dopo l'altra (un foglio ciascuna, di più se ha tante righe). */
export function invoicesPdf(invoices: Invoice[], s: SchoolBilling): Blob {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  invoices.forEach((inv, i) => drawInvoice(doc, inv ?? ({} as Invoice), s, i === 0));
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
