// Prova di carico NestApp: 200 famiglie FINTE (classe "ZZ PROVA CARICO"), nessun dato reale.
// Fasi: login a raffica, prenotazione a raffica, annullamento, giro distribuito su 5 minuti, slot contesi.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const URL_ = 'https://krldyguympndhhkuvkhe.supabase.co';
const KEY = 'sb_publishable_Kc135KrmIuO6xjF-VUU5-A_OqYqwex6';
const SEED = process.env.LT_SEED; const N = 200; const SPREAD_S = Number(process.env.LT_SPREAD_S ?? 300);
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = (i) => [...createHash('sha256').update(`${SEED}-${i}`).digest().subarray(0, 8)].map((b) => A[b % 32]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = []; const phases = {};
async function call(phase, kind, path, { method = 'POST', body, token } = {}) {
  const t0 = performance.now(); let status = 0, text = '';
  try {
    const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${token ?? KEY}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
    status = r.status; text = await r.text();
  } catch (e) { status = -1; text = String(e?.name ?? e); }
  const ms = performance.now() - t0; log.push({ phase, kind, status, ms: Math.round(ms), err: status >= 300 || status < 0 ? text.slice(0, 160) : undefined });
  return { status, text, ms };
}
const fam = Array.from({ length: N }, (_, i) => ({ n: i + 1, code: code(i + 1) }));
async function login(phase, f) {
  const r = await call(phase, 'login', '/functions/v1/family-code-login', { body: { code: f.code } });
  if (r.status !== 200) return false;
  const th = JSON.parse(r.text).token_hash;
  // Come NestApp: verifica dal "telefono", fino a 3 tentativi se Supabase risponde 429.
  for (let i = 0; i < 3; i++) {
    const v = await call(phase, 'verifica', '/auth/v1/verify', { body: { type: 'magiclink', token_hash: th } });
    if (v.status === 200) { f.token = JSON.parse(v.text).access_token; return true; }
    if (v.status !== 429) return false;
    await sleep(2000 * (i + 1));
  }
  return false;
}
async function listSlots(phase, f) {
  const r = await call(phase, 'lista', '/rest/v1/meeting_slots?select=*&order=date,time', { method: 'GET', token: f.token });
  if (r.status === 200) { const rows = JSON.parse(r.text); f.kid ??= null; return rows; } return [];
}
async function myKid(f) {
  const r = await call('setup', 'kid', '/rest/v1/kids?select=id', { method: 'GET', token: f.token });
  if (r.status === 200) f.kid = JSON.parse(r.text)[0]?.id;
}
const book = (phase, f, slot) => call(phase, 'prenota', '/rest/v1/rpc/book_meeting', { body: { p_slot: slot, p_kid: f.kid, p_note: null, p_from: null }, token: f.token });
const cancel = (phase, f, slot) => call(phase, 'annulla', '/rest/v1/rpc/cancel_meeting', { body: { p_slot: slot }, token: f.token });
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); })); }
const mark = (p, t0) => { phases[p] = Math.round((performance.now() - t0) / 1000); };

let t = performance.now();
await Promise.all(fam.map((f) => login('A login a raffica', f))); mark('A login a raffica', t);
// chi non è entrato riprova a gruppi di 10 (serve per le fasi dopo)
await pool(fam.filter((f) => !f.token), 10, async (f) => { for (let k = 0; k < 3 && !f.token; k++) { await login('A2 login ripetuto', f); if (!f.token) await sleep(2000); } });
await pool(fam.filter((f) => f.token), 20, myKid);
const ok = fam.filter((f) => f.token && f.kid);
const first = await listSlots('setup', ok[0]);
const distinct = first.filter((s) => s.teacher_name === 'Prova carico').map((s) => s.id);
const contested = first.filter((s) => s.teacher_name === 'Prova carico contesi').map((s) => s.id);
ok.forEach((f, i) => { f.slot = distinct[i]; });

t = performance.now();
await Promise.all(ok.map(async (f) => { await listSlots('B prenota a raffica', f); await book('B prenota a raffica', f, f.slot); })); mark('B prenota a raffica', t);
t = performance.now(); await pool(ok, 25, (f) => cancel('C annulla', f, f.slot)); mark('C annulla', t);

t = performance.now();
await Promise.all(ok.map(async (f) => { await sleep(Math.random() * SPREAD_S * 1000); await login('D giro in 5 minuti', f); await listSlots('D giro in 5 minuti', f); await book('D giro in 5 minuti', f, f.slot); }));
mark('D giro in 5 minuti', t);
t = performance.now(); await pool(ok, 25, (f) => cancel('E annulla', f, f.slot)); mark('E annulla', t);

t = performance.now();
const wins = {};
await Promise.all(ok.map(async (f) => { const s = contested[Math.floor(Math.random() * contested.length)]; const r = await book('F slot contesi', f, s); if (r.status < 300) (wins[s] ??= []).push(f.n), f.won = s; }));
mark('F slot contesi', t);
await pool(ok.filter((f) => f.won), 20, (f) => cancel('G annulla', f, f.won));

const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null;
const summary = {};
for (const e of log) { const k = `${e.phase} | ${e.kind}`; (summary[k] ??= { n: 0, ok: 0, ms: [], errs: {} }); const s = summary[k]; s.n++; if (e.status >= 200 && e.status < 300) s.ok++; else { const m = `${e.status} ${e.err ?? ''}`.slice(0, 120); s.errs[m] = (s.errs[m] ?? 0) + 1; } s.ms.push(e.ms); }
for (const s of Object.values(summary)) { s.ms.sort((a, b) => a - b); s.p50 = pct(s.ms, 0.5); s.p95 = pct(s.ms, 0.95); s.max = s.ms.at(-1); delete s.ms; }
const doubles = Object.entries(wins).filter(([, v]) => v.length > 1);
const out = { at: new Date().toISOString(), families: N, loggedIn: ok.length, phaseSeconds: phases, contested: { slots: contested.length, winners: Object.values(wins).flat().length, doubleBookings: doubles.length }, summary };
writeFileSync('loadtest-result.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
