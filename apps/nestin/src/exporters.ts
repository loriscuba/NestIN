import JSZip from 'jszip';
import { SECTIONS, type SchoolBilling } from '@nestin/shared';
import { BOLLO_RIF, ESENZIONE_RIF, cap, itDate, type Invoice } from '@nestin/shared';
import { download, fileBase, invoicesPdf, noticeFileBase, noticesPdf } from '@nestin/shared/invoicePdf';
import type { Payer, PaymentNotice } from '@nestin/shared';
import { capOf, code, provOf, provTag, splitName } from './fatturaPaCheck';

export { invoicesPayerIssues, payerIssues } from './fatturaPaCheck';

export { download, fileBase, invoicesPdf, noticeFileBase, noticesPdf };

/** ZIP con un PDF per ogni avviso di pagamento. */
export async function noticesPdfZip(notices: PaymentNotice[], s: SchoolBilling): Promise<Blob> {
  const zip = new JSZip();
  for (const n of notices) zip.file(`${noticeFileBase(n)}.pdf`, noticesPdf([n], s));
  return zip.generateAsync({ type: 'blob' });
}

/** ZIP con un PDF per ogni fattura. */
export async function invoicesPdfZip(invoices: Invoice[], s: SchoolBilling): Promise<Blob> {
  const zip = new JSZip();
  for (const inv of invoices) zip.file(`${fileBase(inv)}.pdf`, invoicesPdf([inv], s));
  return zip.generateAsync({ type: 'blob' });
}

/* ------------------------------------------------------------------ CSV */

const csvCell = (v: string | number): string => {
  const t = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : v;
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/**
 * CSV a righe di fattura (una riga per voce), separatore ";" e decimali con la virgola:
 * si apre in Excel e si importa nei gestionali (SAP, TeamSystem, Zucchetti…) con un tracciato di mappatura.
 */
export function invoicesCsv(invoices: Invoice[], s: SchoolBilling): Blob {
  const head = [
    'NumeroFattura', 'DataFattura', 'DataScadenza', 'Periodo', 'TipoDocumento', 'PartitaIvaEmittente',
    'CodiceFiscaleCliente', 'Cliente', 'Indirizzo', 'CAP', 'Comune', 'Provincia', 'Email',
    'Bambino', 'Sezione', 'NumeroRiga', 'TipoRiga', 'Descrizione', 'OreSettimanali', 'Quantita',
    'PrezzoUnitario', 'ImportoRiga', 'AliquotaIVA', 'NaturaIVA', 'RiferimentoNormativo', 'ImportoBollo', 'TotaleDocumento', 'IBAN'
  ];
  const rows = invoices.flatMap((inv) =>
    inv.lines.map((l, i) => [
      inv.number, itDate(inv.date), itDate(inv.due), cap(inv.monthLabel), 'TD01', s.piva,
      inv.payer.cf, inv.payer.name, inv.payer.address, inv.payer.cap, inv.payer.city, inv.payer.prov, inv.payer.email,
      inv.kidName, SECTIONS[inv.sec]?.name ?? inv.sec, String(i + 1), l.kind, lineDescr(l, s), l.hours !== undefined ? String(l.hours).replace('.', ',') : '', '1',
      l.amount, l.amount, 0, l.natura, l.natura === 'N4' ? ESENZIONE_RIF : BOLLO_RIF, inv.bollo, inv.total, s.iban
    ].map(csvCell).join(';'))
  );
  return new Blob(['﻿' + [head.join(';'), ...rows].join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}

/* ------------------------------------------------------- XML FatturaPA */

/** Lo SdI accetta solo caratteri Latin-1: trattini lunghi, apostrofi tipografici ecc. vanno convertiti. */
const latin1 = (v: string): string =>
  v.replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...').replace(/\u20AC/g, 'EUR').replace(/[^\u0000-\u00FF]/g, '');
const x = (v: string): string => latin1(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const d2 = (n: number): string => n.toFixed(2);
/** Spazi doppi tolti e taglio alla lunghezza massima dello schema (contata sul testo, prima dell'escape). */
const fit = (v: string | undefined, max: number): string => latin1((v ?? '').replace(/\s+/g, ' ').trim()).slice(0, max).trim();
/** Testo lungo al massimo `max` caratteri (schema FatturaPA 1.2.4), con escape XML. */
const t = (v: string | undefined, max: number): string => x(fit(v, max));
/** Anagrafiche in MAIUSCOLO, come le scrive il gestionale (il portale le mostra così come arrivano). */
const T = (v: string | undefined, max: number): string => x(fit(v, max).toLocaleUpperCase('it-IT'));
/** Codici (P. IVA, CF, IBAN): solo lettere maiuscole e cifre, senza spazi. */
/** Progressivo d'invio di 5 caratteri alfanumerici per il nome file SdI. */
const progressivo = (inv: Invoice): string => (Number(inv.date.slice(2, 4)) * 100000 + inv.seq).toString(36).toUpperCase().padStart(5, '0').slice(-5);
export const xmlFileName = (inv: Invoice, s: SchoolBilling): string => `IT${code(s.piva)}_${progressivo(inv)}.xml`;

/**
 * Stessa struttura degli XML esportati dal gestionale di P.E. Savona (namespace di default sulla radice,
 * xmlns="" su Header e Body): il Portale Azienda non legge la variante con prefisso p:.
 */
/**
 * Nel campo Numero va solo il progressivo (es. 1226): il Portale Azienda aggiunge da sé il sezionale
 * scelto all'import (/00), altrimenti il numero diventa 1226/00/00.
 */
/** Descrizione della riga come nel gestionale: "PRESTAZIONE PINGU'S ENGLISH COURSE 26/27: SALDO NOVEMBRE 2026". */
export const lineDescr = (l: Invoice['lines'][number], s: SchoolBilling): string =>
  l.kind === 'bollo' ? 'Imposta di bollo' : `${(s.lineCode ?? 'PRESTAZIONE').trim()} ${l.desc}`.trim().toLocaleUpperCase('it-IT');

/** Fattura elettronica ordinaria FPR12 (versione 1.2) verso un privato senza P. IVA. */
export function fatturaPaXml(inv: Invoice, s: SchoolBilling): string {
  const payer: Partial<Payer> = inv.payer ?? {};
  const [nome, cognome] = splitName(payer.name ?? '');
  // Una persona va scritta con Nome e Cognome (entrambi obbligatori): con una sola parola si usa Denominazione.
  const asDenominazione = payer.denominazione || !cognome;
  const righe = inv.lines.map((l, i) => `
      <DettaglioLinee>
        <NumeroLinea>${i + 1}</NumeroLinea>
        <Descrizione>${t(lineDescr(l, s), 1000)}</Descrizione>
        <Quantita>1.00</Quantita>
        <PrezzoUnitario>${d2(l.amount)}</PrezzoUnitario>
        <PrezzoTotale>${d2(l.amount)}</PrezzoTotale>
        <AliquotaIVA>0.00</AliquotaIVA>
        <Natura>${l.natura}</Natura>
      </DettaglioLinee>`).join('');
  const sum = (n: 'N4' | 'N1') => inv.lines.filter((l) => l.natura === n).reduce((a, l) => a + l.amount, 0);
  const riepilogo = (['N4', 'N1'] as const).filter((n) => sum(n) > 0).map((n) => `
      <DatiRiepilogo>
        <AliquotaIVA>0.00</AliquotaIVA>
        <Natura>${n}</Natura>
        <ImponibileImporto>${d2(sum(n))}</ImponibileImporto>
        <Imposta>0.00</Imposta>
        <RiferimentoNormativo>${t(n === 'N4' ? ESENZIONE_RIF : BOLLO_RIF, 100)}</RiferimentoNormativo>
      </DatiRiepilogo>`).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<FatturaElettronica xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" versione="FPR12" xmlns="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
  <FatturaElettronicaHeader xmlns="">
    <DatiTrasmissione>
      <IdTrasmittente>
        <IdPaese>IT</IdPaese>
        <IdCodice>${code(s.piva)}</IdCodice>
      </IdTrasmittente>
      <ProgressivoInvio>${progressivo(inv)}</ProgressivoInvio>
      <FormatoTrasmissione>FPR12</FormatoTrasmissione>
      <CodiceDestinatario>0000000</CodiceDestinatario>
    </DatiTrasmissione>
    <CedentePrestatore>
      <DatiAnagrafici>
        <IdFiscaleIVA>
          <IdPaese>IT</IdPaese>
          <IdCodice>${code(s.piva)}</IdCodice>
        </IdFiscaleIVA>
        <CodiceFiscale>${code(s.cf)}</CodiceFiscale>
        <Anagrafica>
          <Denominazione>${T(s.ragioneSociale, 80)}</Denominazione>
        </Anagrafica>
        <RegimeFiscale>RF01</RegimeFiscale>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>${t(s.address, 60)}</Indirizzo>
        <CAP>${capOf(s.cap)}</CAP>
        <Comune>${T(s.city, 60)}</Comune>${provTag(s.prov)}
        <Nazione>IT</Nazione>
      </Sede>
    </CedentePrestatore>
    <CessionarioCommittente>
      <DatiAnagrafici>
        <CodiceFiscale>${code(payer.cf)}</CodiceFiscale>
        <Anagrafica>${asDenominazione ? `
          <Denominazione>${T(payer.name, 80)}</Denominazione>` : `
          <Nome>${T(nome, 60)}</Nome>
          <Cognome>${T(cognome, 60)}</Cognome>`}
        </Anagrafica>
      </DatiAnagrafici>
      <Sede>
        <Indirizzo>${T(payer.address, 60)}</Indirizzo>
        <CAP>${capOf(payer.cap)}</CAP>
        <Comune>${T(payer.city, 60)}</Comune>${provTag(payer.prov)}
        <Nazione>IT</Nazione>
      </Sede>
    </CessionarioCommittente>
  </FatturaElettronicaHeader>
  <FatturaElettronicaBody xmlns="">
    <DatiGenerali>
      <DatiGeneraliDocumento>
        <TipoDocumento>TD01</TipoDocumento>
        <Divisa>EUR</Divisa>
        <Data>${inv.date}</Data>
        <Numero>${inv.seq}</Numero>${inv.bollo ? `
        <DatiBollo>
          <BolloVirtuale>SI</BolloVirtuale>
          <ImportoBollo>${d2(inv.bollo)}</ImportoBollo>
        </DatiBollo>` : ''}
        <ImportoTotaleDocumento>${d2(inv.total)}</ImportoTotaleDocumento>
        <Causale>${t(`${inv.lines.some((l) => l.kind === 'retta' || l.kind === 'corso') ? `Retta e corsi ${inv.monthLabel}` : inv.lines.filter((l) => l.kind === 'extra').map((l) => l.label ?? l.desc).join(', ')} – ${inv.kidName}`, 200)}</Causale>
      </DatiGeneraliDocumento>
    </DatiGenerali>
    <DatiBeniServizi>${righe}${riepilogo}
    </DatiBeniServizi>
    <DatiPagamento>
      <CondizioniPagamento>TP02</CondizioniPagamento>
      <DettaglioPagamento>
        <ModalitaPagamento>MP05</ModalitaPagamento>
        <DataScadenzaPagamento>${inv.due}</DataScadenzaPagamento>
        <ImportoPagamento>${d2(inv.total)}</ImportoPagamento>
        <IBAN>${code(s.iban)}</IBAN>
      </DettaglioPagamento>
    </DatiPagamento>
  </FatturaElettronicaBody>
</FatturaElettronica>
`;
}

/** ZIP con un file XML FatturaPA per ogni fattura, pronto per il gestionale o l'intermediario SdI. */
export async function invoicesXmlZip(invoices: Invoice[], s: SchoolBilling): Promise<Blob> {
  const zip = new JSZip();
  for (const inv of invoices) zip.file(xmlFileName(inv, s), fatturaPaXml(inv, s));
  return zip.generateAsync({ type: 'blob' });
}
