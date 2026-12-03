import type { Course, Kid, Payer } from '@nestin/shared';

/** Quello che NestIN ricava da una fattura XML (FatturaPA) già emessa con il gestionale. */
export interface ImportedInvoice {
  numero: string;
  data: string;
  payer: Payer;
  /** Prestazioni esenti (esclusa la riga del bollo), con il nome ripulito dal mese */
  services: { name: string; price: number }[];
}

const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre';

/** "PRESTAZIONE PINGU'S ENGLISH COURSE 26/27: SALDO NOVEMBRE 2026" → "Pingu's English Course 26/27" */
export function serviceName(desc: string): string {
  let t = desc.replace(/^\s*prestazione\s+/i, '').split(':')[0];
  t = t.replace(new RegExp(`\\s*[-–]?\\s*(saldo|acconto)?\\s*(${MESI})\\s+\\d{4}\\s*$`, 'i'), '').trim();
  if (t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|[\s/(])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase());
  return t || desc.trim();
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase());

export function parseFatturaXml(text: string): ImportedInvoice {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Il file non è un XML leggibile.');
  const one = (root: Element | Document, tag: string): Element | undefined => root.getElementsByTagName(tag)[0];
  const txt = (root: Element | Document | undefined, tag: string): string => (root ? one(root, tag)?.textContent?.trim() ?? '' : '');
  const ces = one(doc, 'CessionarioCommittente');
  if (!ces) throw new Error('Nel file non trovo il cliente (CessionarioCommittente): è una fattura FatturaPA?');
  const den = txt(ces, 'Denominazione');
  const name = den || `${txt(ces, 'Nome')} ${txt(ces, 'Cognome')}`.trim();
  const sede = one(ces, 'Sede');
  const payer: Payer = {
    name: titleCase(name),
    cf: txt(ces, 'CodiceFiscale') || txt(one(ces, 'IdFiscaleIVA'), 'IdCodice'),
    address: titleCase(txt(sede, 'Indirizzo')),
    cap: txt(sede, 'CAP'),
    city: titleCase(txt(sede, 'Comune')),
    prov: txt(sede, 'Provincia').toUpperCase(),
    email: '',
    denominazione: !!den
  };
  const services = Array.from(doc.getElementsByTagName('DettaglioLinee'))
    .filter((l) => txt(l, 'Natura') !== 'N1' && !/bollo/i.test(txt(l, 'Descrizione')))
    .map((l) => ({ name: serviceName(txt(l, 'Descrizione')), price: Math.round(Number(txt(l, 'PrezzoTotale')) * 100) / 100 }))
    .filter((s) => s.price > 0);
  if (!services.length) throw new Error('Nel file non trovo prestazioni da importare.');
  return { numero: txt(doc, 'Numero'), data: txt(doc, 'Data'), payer, services };
}

/** Dati aggiunti a mano o importati: restano solo in questo browser (mai nel codice pubblicato). */
export interface LocalImports { kids: Kid[]; payers: Record<number, Payer>; courses: Course[]; enrollments: Record<number, number[]> }
const KEY = 'nestin.imports.v1';
export const EMPTY_IMPORTS: LocalImports = { kids: [], payers: {}, courses: [], enrollments: {} };
export const loadImports = (): LocalImports => {
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...EMPTY_IMPORTS, ...JSON.parse(raw) }; } catch { /* ignore */ }
  return EMPTY_IMPORTS;
};
export const saveImports = (v: LocalImports) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };
