import { useEffect, useRef } from 'react';
import { subscribeTables, supabase, useCloud, type DiaryEntry, type DiaryFlags, type Notice, type NoticeReply, type NoticeTarget, type PayStatus } from '@nestin/shared';

/**
 * Dati operativi della giornata su Supabase (personale collegato): presenze, diario, pasti,
 * rette, comunicazioni e valori della scuola (costo pasto, costi mensili, attestazioni).
 * Nel browser non si salva niente: senza collegamento (demo) restano solo in memoria.
 * Chi può leggere o scrivere cosa lo decidono le regole RLS (permessi per ruolo + moduli).
 */

/** Data di oggi in Italia, AAAA-MM-GG. */
export const todayRome = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());

/** Il prossimo lunedì (oggi, se è lunedì): il giorno per cui la cucina prepara i pasti. */
export const mealDay = (): string => {
  const d = new Date(`${todayRome()}T12:00:00Z`);
  const add = (8 - d.getUTCDay()) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
};

const nowHHMM = (): string =>
  new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

const shortDate = (iso: string): string =>
  new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' }).format(new Date(iso)).replace('.', '');

/** Risposta richiesta alle famiglie: testo del pulsante e di quando hanno risposto. */
export interface NoticeAsk { action: string; done: string }

export interface OpsData {
  attendance: Record<number, { present: boolean; ingresso: string }>;
  diary: Record<number, DiaryEntry[]>;
  diaryFlags: Record<number, DiaryFlags>;
  absMon: Record<number, boolean>;
  pay: Record<number, PayStatus>;
  reminded: Record<number, boolean>;
  notices: Notice[];
  costoPasto?: string;
  costi?: { personale: string; cucina: string; altri: string };
  attGen?: boolean;
}

const TABLES = ['attendance', 'diary_entries', 'diary_flags', 'meal_absences', 'fee_status', 'notices', 'notice_replies', 'app_settings'];

/** Legge tutto quello che il ruolo può vedere; una tabella non permessa resta semplicemente vuota. */
async function fetchOps(): Promise<OpsData> {
  const sb = supabase!;
  const today = todayRome();
  const [att, de, df, ma, fs, no, st, nr] = await Promise.all([
    sb.from('attendance').select('kid_id, present, ingresso').eq('day', today),
    sb.from('diary_entries').select('kid_id, time, text').eq('day', today).order('time'),
    sb.from('diary_flags').select('kid_id, cacca, nanna').eq('day', today),
    sb.from('meal_absences').select('kid_id').eq('day', mealDay()),
    sb.from('fee_status').select('kid_id, status, reminded'),
    sb.from('notices').select('*').order('created_at', { ascending: false }),
    sb.from('app_settings').select('key, value'),
    sb.from('notice_replies').select('notice_id, family_id, created_at').order('created_at')
  ]);
  const errs = [att, de, df, ma, fs, no, st].filter((r) => r.error);
  if (errs.length === 7) throw errs[0].error;
  const out: OpsData = { attendance: {}, diary: {}, diaryFlags: {}, absMon: {}, pay: {}, reminded: {}, notices: [] };
  for (const r of att.data ?? []) out.attendance[r.kid_id] = { present: r.present, ingresso: r.ingresso };
  for (const r of de.data ?? []) (out.diary[r.kid_id] ??= []).push({ time: r.time, text: r.text });
  for (const r of df.data ?? []) out.diaryFlags[r.kid_id] = { cacca: r.cacca, nanna: r.nanna };
  for (const r of ma.data ?? []) out.absMon[r.kid_id] = true;
  for (const r of fs.data ?? []) { out.pay[r.kid_id] = r.status as PayStatus; if (r.reminded) out.reminded[r.kid_id] = true; }
  const dayAgo = Date.now() - 86400000;
  const replies: Record<number, NoticeReply[]> = {};
  for (const r of nr.data ?? []) (replies[r.notice_id] ??= []).push({ familyId: r.family_id, at: r.created_at });
  out.notices = (no.data ?? []).map((r) => ({
    id: r.id, title: r.title, body: r.body, target: r.target as NoticeTarget,
    action: r.action ?? undefined, doneLabel: r.done_label ?? undefined,
    date: r.date_label || shortDate(r.created_at), fresh: new Date(r.created_at).getTime() > dayAgo,
    author: r.author_name || undefined, replies: replies[r.id]?.length ?? 0, replyList: replies[r.id] ?? []
  }));
  for (const r of st.data ?? []) {
    if (r.key === 'meal_cost') out.costoPasto = String(r.value);
    if (r.key === 'costs') out.costi = r.value as OpsData['costi'];
    if (r.key === 'attestazioni') out.attGen = r.value === true;
  }
  return out;
}

/** Scritture su Supabase (solo personale collegato). Ogni funzione restituisce l'errore, se c'è. */
export const opsWrite = {
  attendance: (rows: { kid_id: number; present: boolean; ingresso: string }[]) =>
    supabase!.from('attendance').upsert(rows.map((r) => ({ ...r, day: todayRome(), updated_at: new Date().toISOString() }))),
  diaryAdd: (kidId: number, text: string) =>
    supabase!.from('diary_entries').insert({ kid_id: kidId, day: todayRome(), time: nowHHMM(), text }),
  diaryFlags: (kidId: number, f: DiaryFlags) =>
    supabase!.from('diary_flags').upsert({ kid_id: kidId, day: todayRome(), cacca: f.cacca, nanna: f.nanna }),
  mealAbsence: (kidId: number, absent: boolean) =>
    absent
      ? supabase!.from('meal_absences').upsert({ kid_id: kidId, day: mealDay() })
      : supabase!.from('meal_absences').delete().eq('kid_id', kidId).eq('day', mealDay()),
  fees: (rows: { kid_id: number; status: PayStatus; reminded: boolean }[]) =>
    supabase!.from('fee_status').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() }))),
  notice: (title: string, body: string, target: NoticeTarget, ask?: NoticeAsk) =>
    supabase!.from('notices').insert({
      title, body, target, date_label: shortDate(new Date().toISOString()),
      action: ask?.action ?? null, done_label: ask?.done ?? null
    }),
  noticeDelete: (id: number) => supabase!.from('notices').delete().eq('id', id),
  setting: (key: 'meal_cost' | 'costs' | 'attestazioni', section: string, value: unknown) =>
    supabase!.from('app_settings').upsert({ key, section, value, updated_at: new Date().toISOString() })
};

/** Per il personale collegato: carica i dati operativi e li tiene aggiornati in tempo reale. */
export function useOpsCloud(apply: (d: OpsData | null) => void, onError: (msg: string | null) => void) {
  const cloud = useCloud();
  const live = cloud.role === 'staff' && !!supabase;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (!live) { applyRef.current(null); return; }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => fetchOps().then(
      (d) => { if (alive) { applyRef.current(d); onError(null); } },
      () => { if (alive) onError('Supabase non risponde: i dati della giornata non sono aggiornati.'); }
    );
    void load();
    // Più modifiche ravvicinate (es. "Segna tutti presenti") → una sola rilettura.
    const off = subscribeTables('ops', TABLES, () => { clearTimeout(timer); timer = setTimeout(() => void load(), 250); });
    return () => { alive = false; clearTimeout(timer); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, cloud.userId]);
  return live;
}
