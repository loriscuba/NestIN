import { SECTIONS } from './data';
import { rettaOf } from './utils';
import type { BillingExtra, Course, Kid, MonthRange, Payer, SchoolBilling, SectionId } from './types';

/** Soglia oltre la quale una fattura esente IVA paga 2 € di imposta di bollo. */
export const BOLLO_THRESHOLD = 77.47;
export const BOLLO_AMOUNT = 2;
/** Stesse diciture delle fatture già emesse da P.E. Savona SRL con il suo gestionale. */
export const ESENZIONE_RIF = '"operazione esente" ex art. 10 DPR 633/72';
export const BOLLO_RIF = '"operazione non imponibile" ex art. 15 DPR 633/72';

/** Numero fattura nel formato del gestionale: progressivo annuo + sezionale, es. 1226/00. */
export const invoiceNumber = (seq: number, school: SchoolBilling): string => `${seq}${school.numSuffix ?? ''}`;

export interface InvoiceLine {
  desc: string;
  /** Ore settimanali, solo per i corsi */
  hours?: number;
  amount: number;
  /** N4 = esente (retta e corsi), N1 = escluso art. 15 (recupero bollo) */
  natura: 'N4' | 'N1';
  kind: 'retta' | 'corso' | 'bollo' | 'extra';
  /** Nome breve per le tabelle (corso o prestazione) */
  label?: string;
  /** Prestazione una tantum da cui viene la riga */
  extraId?: number;
}

export interface Invoice {
  seq: number;
  number: string;
  /** AAAA-MM-GG */
  date: string;
  due: string;
  /** Data dell'incasso (fatture emesse dopo il pagamento dell'avviso) */
  paidOn?: string;
  monthKey: string;
  monthLabel: string;
  kidId: number;
  kidName: string;
  sec: SectionId;
  payer: Payer;
  lines: InvoiceLine[];
  /** Somma delle righe esenti (retta + corsi) */
  esente: number;
  bollo: number;
  total: number;
  /** Mesi pagati con questa fattura, se più di uno (pagamento in tranche) */
  months?: string[];
}

export interface Month { key: string; label: string; year: number; month: number }

const MONTH_NAMES = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const pad2 = (n: number) => String(n).padStart(2, '0');
const mk = (y: number, m: number): Month => ({ key: `${y}-${pad2(m)}`, label: `${MONTH_NAMES[m - 1]} ${y}`, year: y, month: m });
/** I mesi di un anno scolastico (settembre–luglio) che inizia a settembre di `startYear`. */
export const schoolYearMonths = (startYear: number): Month[] =>
  Array.from({ length: 11 }, (_, i) => { const m = ((8 + i) % 12) + 1; return mk(m >= 9 ? startYear : startYear + 1, m); });

/** Mesi dell'anno scolastico 2026/27 (settembre–luglio). */
export const SCHOOL_MONTHS: Month[] = schoolYearMonths(2026);
/** Mesi che si possono fatturare: quest'anno scolastico e il prossimo (es. esami di gennaio e giugno dell'anno dopo). */
export const BILLING_MONTHS: Month[] = [...SCHOOL_MONTHS, ...schoolYearMonths(2027)];
/** Mese in corso (AAAA-MM, ora italiana): da qui partono Fatturazione, Rette e anteprime. */
export const currentMonthKey = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 7);
export const DEFAULT_MONTH = currentMonthKey();
/** Mesi da mostrare nei menu: dal mese in corso in avanti, più i mesi passati che hanno già avvisi o fatture. */
export const visibleMonths = (months: Month[], withData: (key: string) => boolean): Month[] => {
  const now = currentMonthKey();
  return months.filter((m) => m.key >= now || withData(m.key));
};
/** Qualsiasi mese AAAA-MM (anche fuori dall'anno scolastico). */
export const monthOf = (key: string): Month => {
  const r = /^(\d{4})-(\d{2})$/.exec(key);
  return r && Number(r[2]) >= 1 && Number(r[2]) <= 12 ? mk(Number(r[1]), Number(r[2])) : mk(Number(DEFAULT_MONTH.slice(0, 4)), Number(DEFAULT_MONTH.slice(5, 7)));
};
export const addMonths = (key: string, n: number): string => {
  const m = monthOf(key);
  const t = m.year * 12 + (m.month - 1) + n;
  return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`;
};
/** Tutti i mesi da `from` a `to` compresi. */
export const monthsBetween = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let k = from; k <= to && out.length < 24; k = addMonths(k, 1)) out.push(k);
  return out;
};
/** "settembre 2026" oppure "settembre 2026 – gennaio 2027" */
export const periodLabel = (months: string[]): string =>
  months.length <= 1 ? monthOf(months[0] ?? DEFAULT_MONTH).label : `${monthOf(months[0]).label} – ${monthOf(months[months.length - 1]).label}`;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const itDate = (iso: string): string => iso.split('-').reverse().join('/');

/** Come le fatture del gestionale: "PINGU'S ENGLISH COURSE 26/27: SALDO NOVEMBRE 2026". */
export const DEFAULT_RETTA_TEXT = 'Retta {sezione} {annoscolastico}: saldo {mese} {anno}';
export const DEFAULT_COURSE_TEXT = '{nome} {annoscolastico}: saldo {mese} {anno}';
export const DEFAULT_LINE_CODE = 'PRESTAZIONE';

/** Anno scolastico breve di un mese: settembre 2026 → "26/27", marzo 2027 → "26/27". */
export const schoolYearShort = (m: Month): string => {
  const y = m.month >= 9 ? m.year : m.year - 1;
  return `${String(y).slice(2)}/${String(y + 1).slice(2)}`;
};

/** Riempie un testo di fattura: {nome}, {mese}, {anno}, {annoscolastico}, {sezione}, {bambino}. */
export function fillText(tpl: string, months: string[], vars: { nome?: string; sezione?: string; bambino?: string }): string {
  const ms = (months.length ? months : [DEFAULT_MONTH]).map(monthOf);
  const first = ms[0], last = ms[ms.length - 1];
  const mese = ms.length === 1 ? MONTH_NAMES[first.month - 1] : `${MONTH_NAMES[first.month - 1]}-${MONTH_NAMES[last.month - 1]}`;
  const anno = first.year === last.year ? String(first.year) : `${first.year}/${String(last.year).slice(2)}`;
  const out = tpl
    .replace(/\{nome\}/gi, vars.nome ?? '')
    .replace(/\{mese\}/gi, mese)
    .replace(/\{anno\}/gi, anno)
    .replace(/\{annoscolastico\}/gi, schoolYearShort(first))
    .replace(/\{sezione\}/gi, vars.sezione ?? '')
    .replace(/\{bambino\}/gi, vars.bambino ?? '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return ms.length > 1 ? `${out} (${ms.length} mesi)` : out;
}

/** Mese AAAA-MM da una chiave o da un'etichetta come "ottobre 2026". */
const toKey = (keyOrLabel: string): string => {
  if (/^\d{4}-\d{2}$/.test(keyOrLabel)) return keyOrLabel;
  const [name, y] = keyOrLabel.toLowerCase().split(' ');
  const m = MONTH_NAMES.indexOf(name);
  return m >= 0 && y ? `${y}-${pad2(m + 1)}` : DEFAULT_MONTH;
};

/** Riga di una prestazione una tantum. */
export const extraLine = (x: BillingExtra): InvoiceLine => ({
  desc: (x.descr || x.name).trim(), amount: round2(x.amount), natura: 'N4', kind: 'extra', label: x.name, extraId: x.id
});

/** Totali e bollo di un elenco di righe esenti (aggiunge la riga del bollo se va alla famiglia). */
function finish(base: InvoiceLine[], school: SchoolBilling) {
  const lines = [...base];
  const esente = round2(lines.reduce((a, l) => a + l.amount, 0));
  const bollo = esente > BOLLO_THRESHOLD ? BOLLO_AMOUNT : 0;
  if (bollo && school.bolloToFamily) lines.push({ desc: 'Imposta di bollo', amount: bollo, natura: 'N1', kind: 'bollo' });
  const total = round2(lines.reduce((a, l) => a + l.amount, 0));
  return { lines, esente, bollo, total };
}

/**
 * Righe e totali della fattura di un bambino: retta della sezione + corsi assegnati per i mesi indicati
 * (uno, o più se paga in tranche), più le prestazioni una tantum da mettere nella stessa fattura (+ bollo).
 * `period`: mese (AAAA-MM o "ottobre 2026") oppure elenco di mesi.
 */
export function buildLines(kid: Kid, courseIds: number[], courses: Course[], school: SchoolBilling, period: string | string[], extras: BillingExtra[] = []) {
  const months = (Array.isArray(period) ? period : [toKey(period)]);
  const n = months.length;
  const lines: InvoiceLine[] = [];
  if (n && !kid.soloCorsi) {
    lines.push({ desc: fillText(school.rettaText || DEFAULT_RETTA_TEXT, months, { sezione: SECTIONS[kid.sec]?.name ?? kid.sec, bambino: kid.name }), amount: round2(rettaOf(kid) * n), natura: 'N4', kind: 'retta', label: 'Retta' });
  }
  if (n) {
    for (const c of courses) {
      if (courseIds.includes(c.id)) lines.push({ desc: fillText(school.courseText || DEFAULT_COURSE_TEXT, months, { nome: c.name, bambino: kid.name }), hours: c.hours, amount: round2(c.price * n), natura: 'N4', kind: 'corso', label: c.name });
    }
  }
  for (const x of extras) lines.push(extraLine(x));
  return finish(lines, school);
}

/** Dove sta il mese per un bambino che paga in tranche: mesi da fatturare ora ([] = già pagato con una tranche). */
export function monthsToBill(monthKey: string, ranges: MonthRange[] = []): string[] {
  const r = ranges.find((x) => x.from <= monthKey && monthKey <= x.to);
  if (!r) return [monthKey];
  return r.from === monthKey ? monthsBetween(r.from, r.to) : [];
}

export interface BillingOptions {
  /** Prestazioni una tantum e voci manuali (entrano quelle del mese) */
  extras?: BillingExtra[];
  /** Pagamenti in tranche per bambino */
  plans?: Record<number, MonthRange[]>;
}

/** Fatture del mese per tutti i bambini, numerate da `firstSeq` (demo di settembre). Le fatture a zero non si emettono. */
export function buildInvoices(
  monthKey: string, kids: Kid[], enrollments: Record<number, number[]>, courses: Course[],
  payers: Record<number, Payer>, school: SchoolBilling, firstSeq: number, opts: BillingOptions = {}
): Invoice[] {
  const m = monthOf(monthKey);
  const date = `${m.key}-01`;
  const due = `${m.key}-${pad2(school.dueDay)}`;
  const monthExtras = (opts.extras ?? []).filter((x) => x.monthKey === monthKey);
  const out: Invoice[] = [];
  for (const kid of kids) {
    const months = monthsToBill(monthKey, opts.plans?.[kid.id]);
    const mine = monthExtras.filter((x) => x.kidIds.includes(kid.id));
    const r = buildLines(kid, enrollments[kid.id] ?? [], courses, school, months, mine);
    if (!r.lines.length || r.total <= 0) continue;
    const seq = firstSeq + out.length;
    out.push({
      seq, number: invoiceNumber(seq, school), date, due, monthKey, monthLabel: periodLabel(months.length ? months : [monthKey]),
      kidId: kid.id, kidName: kid.name, sec: kid.sec, payer: payers[kid.id], lines: r.lines, esente: r.esente, bollo: r.bollo, total: r.total,
      ...(months.length > 1 ? { months } : {})
    });
  }
  return out;
}

/** Titolo breve di una fattura: il periodo, oppure le prestazioni se ha solo voci una tantum. */
export const invoiceTitle = (inv: { monthLabel: string; lines: InvoiceLine[] }): string =>
  inv.lines.some((l) => l.kind === 'retta' || l.kind === 'corso')
    ? cap(inv.monthLabel)
    : inv.lines.filter((l) => l.kind === 'extra').map((l) => l.label ?? l.desc).join(', ') || cap(inv.monthLabel);
