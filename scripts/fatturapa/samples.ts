/**
 * Genera XML FatturaPA di prova con il codice vero di NestIN (dati DEMO, mai reali):
 * fatture del mese, tranche, prestazioni una tantum, fatture da avviso pagato e casi limite
 * (nome di una parola, CF minuscolo, CAP/IBAN con spazi, testi lunghi o con caratteri non Latin-1).
 * Uso: npm run check:fatturapa  (genera in /tmp/nestin-fatturapa e valida con xmllint contro lo schema 1.2.4)
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from '../../packages/shared/src/data';
import { buildInvoices, type Invoice } from '../../packages/shared/src/billing';
import { invoiceFromNotice } from '../../packages/shared/src/payments';
import type { BillingExtra, Payer, SchoolBilling } from '../../packages/shared/src/types';
import { fatturaPaXml, xmlFileName } from '../../apps/nestin/src/exporters';

const dir = process.argv[2] || '/tmp/nestin-fatturapa';
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const school: SchoolBilling = { ...SCHOOL_BILLING_DEFAULT };
const out: Invoice[] = [];

// 1. Fatture di ottobre per tutti i bambini demo (retta + corsi + bollo)
out.push(...buildInvoices('2026-10', INITIAL_KIDS, INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, school, 100));

// 2. Tranche (ottobre–dicembre) + prestazione una tantum nella stessa fattura + una sola prestazione
const exam: BillingExtra = { id: 1, kind: 'gruppo', name: 'Esame Cambridge Starters', descr: 'Esame Cambridge Starters – 16 gennaio 2027 “sessione invernale”…', amount: 95, monthKey: '2026-10', separate: false, kidIds: [1, 2] };
const small: BillingExtra = { id: 2, kind: 'singola', name: 'Materiale', descr: '', amount: 20, monthKey: '2026-10', separate: false, kidIds: [14] };
out.push(...buildInvoices('2026-10', INITIAL_KIDS.slice(0, 3), INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, school, 200, { extras: [exam], plans: { 1: [{ from: '2026-10', to: '2026-12' }] } }));
out.push(...buildInvoices('2026-10', [{ ...INITIAL_KIDS[13], soloCorsi: true }], {}, INITIAL_COURSES, INITIAL_PAYERS, school, 300, { extras: [small] }));

// 3. Fattura emessa da avviso pagato (data dopo l'incasso)
const base = out[0];
out.push(invoiceFromNotice({ ...base, paidOn: '2026-10-08' } as never, 400, school, '2026-10-09'));

// 4. Casi limite dell'anagrafica
const odd: Payer[] = [
  { name: 'Cher', cf: 'chrxxx85a01z101x', address: 'Via Roma 1', cap: '17 100', city: 'Savona', prov: 'sv', email: '' },
  { name: '  Maria   De Luca  ', cf: ' DLCMRA85A41Z101Y ', address: 'Via dei Mille, 12 – scala B interno 4, presso Condominio Lungomare di Ponente', cap: '17047', city: 'Quiliano', prov: 'Savona', email: '' },
  { name: 'Associazione Genitori Pingu’s & Co.', cf: '01234567890', address: 'Piazza Sisto IV 1', cap: '17100', city: 'Savona', prov: 'SV', email: '', denominazione: true }
];
odd.forEach((p, i) => out.push({ ...base, seq: 500 + i, number: `${500 + i}/00`, payer: p }));

// 5. Scuola con IBAN scritto con gli spazi e numero con sezionale
out.push({ ...base, seq: 600, number: '600/00' });
const spaced: SchoolBilling = { ...school, iban: 'IT85 O030 7502 200C C850 0877 699', piva: ' 01825430091 ', cap: '17047 ' };

let n = 0;
for (const inv of out) {
  const s = inv.seq === 600 ? spaced : school;
  writeFileSync(`${dir}/${String(++n).padStart(3, '0')}_${xmlFileName(inv, s)}`, fatturaPaXml(inv, s), 'utf8');
}
console.log(`${n} XML in ${dir}`);
