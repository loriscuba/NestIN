import type { Kid, NoticeTarget, PayStatus, SectionId } from './types';
import { SECTIONS } from './data';

export const num = (v: string | number): number => {
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? 0 : n;
};
export const eur = (n: number): string => '€ ' + Math.round(n).toLocaleString('it-IT');
export const eur2 = (n: number): string => '€ ' + n.toFixed(2).replace('.', ',');
export const initials = (name: string): string => name.split(' ').map((p) => p[0]).join('');
export const firstName = (name: string): string => name.split(' ')[0];
export const lastName = (name: string): string => name.split(' ')[1] ?? '';

export const dietaOf = (nota: string): string => {
  if (nota.includes('latticini')) return 'Senza latticini';
  if (nota.includes('glutine')) return 'Senza glutine';
  if (nota.includes('uova')) return 'Senza uova';
  if (nota.includes('frutta secca')) return 'Senza frutta secca';
  return '';
};

export const PAY_META: Record<PayStatus, { label: string; cls: string }> = {
  paid: { label: 'Pagata', cls: 'ok' },
  wait: { label: 'In attesa', cls: 'warn' },
  late: { label: 'Scaduta', cls: 'bad' }
};

export const secClass = (s: SectionId): string => s;
export const secName = (s: SectionId): string => SECTIONS[s].name;
export const rettaOf = (k: Kid): number => (k.soloCorsi ? 0 : SECTIONS[k.sec].retta);

export const targetClass = (t: NoticeTarget): string => (t === 'Tutti' ? 'navy-soft' : t);
export const targetLabel = (t: NoticeTarget): string => (t === 'Tutti' ? 'Tutti' : SECTIONS[t].name);
/** Un avviso è visibile a una sezione se è per Tutti o per quella sezione. */
export const noticeVisibleTo = (t: NoticeTarget, sec: SectionId): boolean => t === 'Tutti' || t === sec;

/** Età da data di nascita (AAAA-MM-GG): sotto i 2 anni in mesi, poi in anni. */
export function etaDa(nascita: string | undefined, oggi: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascita ?? '');
  if (!m) return '—';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let mesi = (oggi.getFullYear() - y) * 12 + (oggi.getMonth() + 1 - mo);
  if (oggi.getDate() < d) mesi--;
  if (mesi < 0) return '—';
  if (mesi < 24) return mesi === 1 ? '1 mese' : `${mesi} mesi`;
  const anni = Math.floor(mesi / 12);
  return `${anni} anni`;
}
