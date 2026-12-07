/**
 * Controlli e normalizzazioni per l'XML FatturaPA (schema 1.2.4) senza dipendenze pesanti:
 * si importa anche nella pagina Fatturazione senza caricare jsPDF/JSZip.
 */
import type { Invoice, Payer } from '@nestin/shared';

const clean = (v: string | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();
export const code = (v: string | undefined): string => (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const capOf = (v: string | undefined): string => (v ?? '').replace(/\D/g, '');
/** Sigla di provincia di 2 lettere; se non c'è (es. "Savona" scritto per intero) il campo, facoltativo, si omette. */
export const provOf = (v: string | undefined): string | null => { const p = (v ?? '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(p) ? p : null; };
export const provTag = (v: string | undefined): string => { const p = provOf(v); return p ? `
        <Provincia>${p}</Provincia>` : ''; };
/** Nome e cognome dell'intestatario: la prima parola è il nome, il resto il cognome (come nei dati di NestIN). */
export const splitName = (full: string): [string, string] => {
  const [nome, ...rest] = full.replace(/\s+/g, ' ').trim().split(' ');
  return [nome ?? '', rest.join(' ')];
};

/**
 * Cosa manca nell'anagrafica di chi paga perché lo SdI accetti la fattura
 * (lo schema 1.2.4 vuole CF di 11–16 caratteri, CAP di 5 cifre, nome e cognome entrambi presenti).
 */
export function payerIssues(p: Partial<Payer> | undefined): string[] {
  if (!p) return ["manca l'intestatario della fattura"];
  const out: string[] = [];
  const cf = code(p.cf);
  if (!/^([A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]|\d{11})$/.test(cf)) out.push('codice fiscale non valido');
  if (!clean(p.name)) out.push('manca il nome');
  else if (!p.denominazione && !splitName(p.name ?? '')[1]) out.push('manca il cognome');
  if (!clean(p.address)) out.push("manca l'indirizzo");
  if (!/^\d{5}$/.test(capOf(p.cap))) out.push('CAP di 5 cifre');
  if (!clean(p.city)) out.push('manca il comune');
  if ((p.prov ?? '').trim() && !provOf(p.prov)) out.push('provincia con la sigla di 2 lettere');
  return out;
}

/** Fatture con anagrafica incompleta, come "N. 12 Sofia Ricci: codice fiscale non valido". */
export const invoicesPayerIssues = (invoices: Invoice[]): string[] =>
  invoices.flatMap((inv) => { const p = payerIssues(inv.payer); return p.length ? [`N. ${inv.number} ${inv.kidName}: ${p.join(', ')}`] : []; });

