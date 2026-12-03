/**
 * Genera il SQL con i soli DATI DEMO (packages/shared/src/data.ts) da caricare su Supabase.
 * Uso: npm run seed:sql > supabase/seed.sql   (mai dati reali di bambini o famiglie)
 */
import { INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_KIDS, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT } from '../packages/shared/src/data';
import { buildInvoices } from '../packages/shared/src/billing';

const q = (v: unknown): string => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const j = (v: unknown): string => `${q(JSON.stringify(v))}::jsonb`;
const out: string[] = ['-- Dati demo NestIN (generati da scripts/seed-demo.ts)', 'begin;'];

out.push('insert into public.families (id, payer) overriding system value values');
out.push(INITIAL_KIDS.map((k) => `  (${k.id}, ${j(INITIAL_PAYERS[k.id] ?? {})})`).join(',\n') + '\non conflict (id) do nothing;');
out.push("select setval(pg_get_serial_sequence('public.families', 'id'), (select max(id) from public.families));");

out.push('insert into public.kids (id, family_id, sec, name, info) values');
out.push(INITIAL_KIDS.map((k) => `  (${k.id}, ${k.id}, ${q(k.sec)}, ${q(k.name)}, ${j(k)})`).join(',\n') + '\non conflict (id) do nothing;');

out.push('insert into public.courses (id, name, price, hours, descr) values');
out.push(INITIAL_COURSES.map((c) => `  (${c.id}, ${q(c.name)}, ${c.price}, ${c.hours}, ${q(c.desc)})`).join(',\n') + '\non conflict (id) do nothing;');

const enr = Object.entries(INITIAL_ENROLLMENTS).flatMap(([k, cs]) => cs.map((c) => `  (${k}, ${c})`));
if (enr.length) out.push('insert into public.enrollments (kid_id, course_id) values\n' + enr.join(',\n') + '\non conflict do nothing;');

out.push(`insert into public.school_settings (id, data) values (1, ${j(SCHOOL_BILLING_DEFAULT)}) on conflict (id) do nothing;`);

const sept = buildInvoices('2026-09', INITIAL_KIDS, INITIAL_ENROLLMENTS, INITIAL_COURSES, INITIAL_PAYERS, SCHOOL_BILLING_DEFAULT, 1);
out.push('insert into public.invoices (month_key, seq, number, issued_on, kid_id, family_id, total, data) values');
out.push(sept.map((i) => `  (${q(i.monthKey)}, ${i.seq}, ${q(i.number)}, ${q(i.date)}, ${i.kidId}, ${i.kidId}, ${i.total}, ${j(i)})`).join(',\n') + '\non conflict (month_key, kid_id) do nothing;');
out.push('commit;');
console.log(out.join('\n'));
