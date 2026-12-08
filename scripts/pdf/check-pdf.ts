/**
 * Controllo rapido: genera fattura e avviso PDF con campi vuoti/mancanti
 * (genitore non inserito, niente indirizzo, righe senza descrizione, date mancanti…).
 * Uso: npm run check:pdf
 */
import { invoicesPdf, noticesPdf, fileBase, noticeFileBase } from '../../packages/shared/src/invoicePdf';
import type { Invoice } from '../../packages/shared/src/billing';
import type { PaymentNotice } from '../../packages/shared/src/payments';
import type { SchoolBilling } from '../../packages/shared/src/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const any = (v: unknown) => v as any;

const school = any({ ragioneSociale: 'Scuola Prova SRL', piva: '00000000000', cf: '00000000000', address: 'Via Prova 1', cap: '00000', city: 'Prova', prov: 'PR', iban: 'IT00X0000000000000000000000' });
const emptySchool = any({});

const fullInv = any({
  seq: 1, number: '2026/001', date: '2026-12-08', due: '2026-12-15', paidOn: '2026-12-05', monthKey: '2026-12', monthLabel: 'dicembre 2026',
  kidId: 1, kidName: 'Bimbo Prova', sec: 'farm',
  payer: { name: 'Genitore Prova', cf: 'PRVGNT80A01H501Z', address: 'Via Prova 2', cap: '00000', city: 'Prova', prov: 'PR', email: '' },
  lines: [{ kind: 'retta', desc: 'Retta mensile dicembre 2026', amount: 300 }, { kind: 'corso', desc: 'Inglese', hours: 1.5, amount: 40 }, { kind: 'bollo', desc: 'Recupero bollo', amount: 2 }],
  esente: 340, bollo: 2, total: 342
});
const emptyInvs: Invoice[] = [
  any({}),
  any({ number: null, date: null, due: null, kidName: null, sec: 'zzz', payer: null, lines: null, esente: null, bollo: null, total: null }),
  any({ ...fullInv, paidOn: undefined, payer: { name: '', cf: '' }, lines: [{ kind: 'manuale', desc: undefined, amount: undefined, hours: null }, {}, null] }),
  any({ ...fullInv, monthLabel: undefined, sec: undefined, number: 1226 }),
];

const fullNotice = any({ monthKey: '2026-12', monthLabel: 'dicembre 2026', kidId: 1, kidName: 'Bimbo Prova', sec: 'farm', payer: fullInv.payer, lines: fullInv.lines, total: 342, due: '2026-12-15', causale: 'Retta dicembre 2026 Bimbo Prova' });
const emptyNotices: PaymentNotice[] = [
  any({}),
  any({ kidName: null, monthLabel: null, sec: null, payer: { name: null, address: 'Via X' }, lines: [{ desc: null, amount: null }, null], total: null, due: null, causale: null }),
  any({ ...fullNotice, payer: undefined, causale: '' }),
];

let failed = 0;
const pending: Promise<void>[] = [];
const tryIt = (label: string, fn: () => unknown) => {
  try {
    const out = fn();
    if (out instanceof Blob) {
      // jsPDF non comprime: nel file si leggono i testi. Non devono comparire "undefined"/"null"/"NaN".
      pending.push(out.text().then((raw) => {
        // Le immagini (logo) sono dati binari: si tolgono prima di cercare i testi.
        const bad = raw.replace(/\/Subtype \/Image[\s\S]*?endstream/g, '').match(/\((?:[^()]*?)\b(undefined|null|NaN)\b/);
        if (bad) { failed++; console.log(`ERRORE ${label}: nel PDF compare "${bad[1]}"`); } else console.log(`ok   ${label}`);
      }));
    } else console.log(`ok   ${label}`);
  } catch (e) { failed++; console.log(`ERRORE ${label}: ${(e as Error).message}`); }
};

tryIt('fattura completa', () => invoicesPdf([fullInv], school));
tryIt('avviso completo', () => noticesPdf([fullNotice], school));
emptyInvs.forEach((inv, i) => {
  tryIt(`fattura con campi vuoti #${i + 1}`, () => invoicesPdf([inv], school));
  tryIt(`nome file fattura #${i + 1}`, () => fileBase(inv));
});
emptyNotices.forEach((n, i) => {
  tryIt(`avviso con campi vuoti #${i + 1}`, () => noticesPdf([n], school));
  tryIt(`nome file avviso #${i + 1}`, () => noticeFileBase(n));
});
tryIt('PDF unico fatture miste', () => invoicesPdf([fullInv, ...emptyInvs], school));
tryIt('PDF unico avvisi misti', () => noticesPdf([fullNotice, ...emptyNotices], school));
tryIt('dati scuola vuoti (fattura)', () => invoicesPdf([fullInv], emptySchool));
tryIt('dati scuola vuoti (avviso)', () => noticesPdf([fullNotice], emptySchool));

void Promise.all(pending).then(() => {
  if (failed) { console.log(`\n${failed} controlli falliti`); process.exit(1); }
  console.log('\nTutti i PDF generati senza errori');
});
