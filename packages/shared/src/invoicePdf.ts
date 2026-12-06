import { jsPDF } from 'jspdf';
import { SECTIONS } from './data';
import type { SchoolBilling } from './types';
import { cap, itDate, type Invoice } from './billing';
import type { PaymentNotice } from './payments';

/**
 * PDF della fattura (copia di cortesia), usato sia da NestIN sia da NestApp.
 * Si importa a parte (`@nestin/shared/invoicePdf`) così jsPDF si carica solo quando serve.
 */

const money = (n: number): string => n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const NAVY: [number, number, number] = [23, 48, 94];
const SUN: [number, number, number] = [244, 196, 48];
const MUTED: [number, number, number] = [91, 82, 71];

/* ------------------------------------------------------------------ PDF */

function drawInvoice(doc: jsPDF, inv: Invoice, s: SchoolBilling) {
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
  doc.text(s.ragioneSociale, L, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${s.address} · ${s.cap} ${s.city} (${s.prov})`, L, 22);
  doc.text(`P. IVA ${s.piva} · C.F. ${s.cf}`, L, 27.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('FATTURA', R, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`N. ${inv.number}`, R, 22, { align: 'right' });
  doc.text(`del ${itDate(inv.date)}`, R, 27.5, { align: 'right' });

  // Destinatario e riferimento bambino
  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('INTESTATARIO', L, 50);
  doc.text('RIFERIMENTO', 118, 50);
  doc.setTextColor(...NAVY);
  doc.setFontSize(11);
  doc.text(inv.payer.name, L, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`C.F. ${inv.payer.cf}`, L, 63);
  doc.text(inv.payer.address, L, 68.5);
  doc.text(`${inv.payer.cap} ${inv.payer.city} (${inv.payer.prov})`, L, 74);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(inv.kidName, 118, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Sezione ${SECTIONS[inv.sec].name}`, 118, 63);
  doc.text(`Periodo: ${cap(inv.monthLabel)}`, 118, 68.5);
  doc.text(inv.paidOn ? `Pagata il ${itDate(inv.paidOn)}` : `Scadenza: ${itDate(inv.due)}`, 118, 74);

  // Tabella righe
  let y = 90;
  doc.setFillColor(248, 244, 236);
  doc.rect(L, y - 6, R - L, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text('Descrizione', L + 3, y);
  doc.text('Ore/sett.', 140, y, { align: 'right' });
  doc.text('Importo', R - 3, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  y += 10;
  for (const l of inv.lines) {
    const desc = doc.splitTextToSize(l.desc, 100) as string[];
    doc.text(desc[0] + (desc.length > 1 ? '…' : ''), L + 3, y);
    if (l.hours !== undefined) doc.text(String(l.hours).replace('.', ','), 140, y, { align: 'right' });
    doc.text(`€ ${money(l.amount)}`, R - 3, y, { align: 'right' });
    doc.setDrawColor(239, 231, 216);
    doc.line(L, y + 3.5, R, y + 3.5);
    y += 10;
  }

  // Totali
  y += 4;
  const tot = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.text(label, 140, y, { align: 'right' });
    doc.text(value, R - 3, y, { align: 'right' });
    y += 7;
  };
  doc.setFontSize(10);
  tot('Totale esente IVA (N4)', `€ ${money(inv.esente)}`);
  const recupero = inv.lines.find((l) => l.kind === 'bollo');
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
  doc.text('PAGAMENTO', L, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...NAVY);
  doc.setFontSize(10);
  if (inv.paidOn) {
    doc.text(`Pagata con bonifico il ${itDate(inv.paidOn)} · IBAN ${s.iban}`, L, y + 6);
    doc.text(`Rif.: Fattura ${inv.number} – ${inv.kidName}`, L, y + 11.5);
  } else {
    doc.text(`Bonifico entro il ${itDate(inv.due)} · IBAN ${s.iban}`, L, y + 6);
    doc.text(`Causale: Fattura ${inv.number} – ${inv.kidName}`, L, y + 11.5);
  }

  y += 24;
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  const notes = [
    'Operazione esente IVA ai sensi dell\'art. 10 n. 20 DPR 633/72.',
    inv.bollo ? `Imposta di bollo di € ${money(inv.bollo)} assolta in modo virtuale.` : '',
    'Le rette sono detraibili nella dichiarazione dei redditi se pagate con strumenti tracciabili.',
    'Copia di cortesia: la fattura elettronica è trasmessa tramite il Sistema di Interscambio (SdI).'
  ].filter(Boolean);
  notes.forEach((n, i) => doc.text(n, L, y + i * 4.6));

  doc.setFontSize(8);
  doc.text(`${s.ragioneSociale} · documento generato con NestIN`, W / 2, 287, { align: 'center' });
}

/** Un unico PDF con una pagina per fattura. */
export function invoicesPdf(invoices: Invoice[], s: SchoolBilling): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  invoices.forEach((inv, i) => {
    if (i > 0) doc.addPage();
    drawInvoice(doc, inv, s);
  });
  return doc.output('blob');
}

export const fileBase = (inv: Invoice): string =>
  `Fattura_${inv.number.replace('/', '-')}_${inv.kidName.replace(/\s+/g, '_')}`;


/* ------------------------------------------------- avviso di pagamento */

/** Avviso di pagamento: richiesta di pagamento, NON fattura (la fattura si emette dopo l'incasso). */
function drawNotice(doc: jsPDF, n: PaymentNotice, s: SchoolBilling) {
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
  doc.text(s.ragioneSociale, L, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${s.address} · ${s.cap} ${s.city} (${s.prov})`, L, 22);
  doc.text(`P. IVA ${s.piva} · C.F. ${s.cf}`, L, 27.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('AVVISO DI PAGAMENTO', R, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(cap(n.monthLabel), R, 22, { align: 'right' });
  doc.text('Non è una fattura', R, 27.5, { align: 'right' });

  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('PER', L, 50);
  doc.text('RIFERIMENTO', 118, 50);
  doc.setTextColor(...NAVY);
  doc.setFontSize(11);
  doc.text(n.payer?.name ?? `Famiglia di ${n.kidName}`, L, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (n.payer?.address) {
    doc.text(n.payer.address, L, 63);
    doc.text(`${n.payer.cap} ${n.payer.city} (${n.payer.prov})`, L, 68.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(n.kidName, 118, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Sezione ${SECTIONS[n.sec]?.name ?? n.sec}`, 118, 63);
  doc.text(`Periodo: ${cap(n.monthLabel)}`, 118, 68.5);

  let y = 86;
  doc.setFillColor(248, 244, 236);
  doc.rect(L, y - 6, R - L, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text('Descrizione', L + 3, y);
  doc.text('Importo', R - 3, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  y += 10;
  for (const l of n.lines) {
    const desc = doc.splitTextToSize(l.desc, 130) as string[];
    doc.text(desc[0] + (desc.length > 1 ? '…' : ''), L + 3, y);
    doc.text(`€ ${money(l.amount)}`, R - 3, y, { align: 'right' });
    doc.setDrawColor(239, 231, 216);
    doc.line(L, y + 3.5, R, y + 3.5);
    y += 10;
  }
  y += 4;
  doc.setFillColor(...SUN);
  doc.roundedRect(96, y - 6.5, R - 96, 11, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Importo da pagare', 140, y, { align: 'right' });
  doc.text(`€ ${money(n.total)}`, R - 3, y, { align: 'right' });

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
    doc.text(label, L + 6, yy);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(11);
    doc.setTextColor(...NAVY);
    const v = doc.splitTextToSize(value, R - L - 52) as string[];
    doc.text(v, L + 44, yy);
  };
  row('BONIFICO A', s.ragioneSociale, y + 9);
  row('IBAN', s.iban, y + 17, true);
  row('IMPORTO', `€ ${money(n.total)}`, y + 25, true);
  row('SCADENZA', itDate(n.due), y + 33, true);
  row('CAUSALE', n.causale, y + 41);

  y += 60;
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const notes = [
    'Questo documento NON è una fattura: è la richiesta di pagamento del mese.',
    'La fattura sarà emessa dopo il ricevimento del pagamento e la troverete nell\'app NestApp (sezione Rette).',
    'Indicate la causale così com\'è scritta, per collegare subito il bonifico al vostro avviso.',
    'Le rette sono detraibili nella dichiarazione dei redditi se pagate con strumenti tracciabili.'
  ];
  notes.forEach((t, i) => doc.text(t, L, y + i * 5));

  doc.setFontSize(8);
  doc.text(`${s.ragioneSociale} · avviso generato con NestIN`, W / 2, 287, { align: 'center' });
}

/** Un unico PDF con una pagina per avviso. */
export function noticesPdf(notices: PaymentNotice[], s: SchoolBilling): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  notices.forEach((n, i) => {
    if (i > 0) doc.addPage();
    drawNotice(doc, n, s);
  });
  return doc.output('blob');
}

export const noticeFileBase = (n: PaymentNotice): string =>
  `Avviso_pagamento_${n.monthKey}_${n.kidName.replace(/\s+/g, '_')}`;

/* -------------------------------------------------------------- download */

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
