import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEMO_CHILD_ID, INITIAL_DIARY, INITIAL_DIARY_FLAGS, INITIAL_KIDS, NO_DIARY_FLAGS, INITIAL_NOTICES, noticeVisibleTo, subscribeTables, supabase, useCloud, usePref, useIssuedInvoices, usePaymentNotices, type NoticeTarget, type PaymentNotice, type DiaryEntry, type Invoice, type DiaryFlags, type Kid, type Notice } from '@nestin/shared';

interface Absence { day: string; reason: string }

interface Store {
  child: Kid;
  /** Figli della famiglia collegata (più di uno: si sceglie in alto) */
  kids: Kid[];
  selectChild: (id: number) => void;
  diary: DiaryEntry[];
  diaryFlags: DiaryFlags;
  notices: Notice[];
  done: Record<number, boolean>;
  markDone: (id: number) => void;
  absence: Absence | null;
  sendAbsence: (a: Absence) => void;
  clearAbsence: () => void;
  /** Avvisi di pagamento di questo bambino non ancora fatturati (da pagare o pagati), dal più recente */
  payNotices: PaymentNotice[];
  /** Fatture emesse dalla segreteria per questo bambino, dalla più recente */
  invoices: Invoice[];
  /** Mesi (AAAA-MM) con una fattura arrivata mentre l'app era aperta e non ancora vista */
  newInvoices: string[];
  markInvoicesSeen: () => void;
  /** Bambini della famiglia con un avviso di pagamento da pagare non ancora visto in Rette (pallino su "Rette"). */
  unseenPayKids: number[];
  /** Segna come visti gli avvisi da pagare del bambino scelto (all'apertura di Rette). */
  markPayNoticesSeen: () => void;
  /** Rilegge da Supabase i dati della famiglia (es. una comunicazione appena aperta da una notifica). */
  refresh: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error('StoreProvider mancante');
  return c;
}

/**
 * Pallino su "Rette": un avviso da pagare (stato 'sent') è "nuovo" finché il genitore non apre Rette con quel bambino.
 * La chiave cambia se la scuola manda un promemoria o se l'avviso scade senza pagamento: il pallino torna.
 * Quando l'avviso risulta pagato il pallino sparisce da solo. Le chiavi viste stanno nelle preferenze dell'utente (user_prefs).
 */
const PAY_SEEN_PREF = 'nestapp.avvisiPagamentoVisti';
const payKey = (n: PaymentNotice, today: string) =>
  `${n.kidId}:${n.monthKey}:${n.sentAt}:${n.remindedAt ?? ''}${n.due < today ? ':scaduto' : ''}`;

const todayRome = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());

/** Dati della famiglia collegata, letti da Supabase (le regole RLS mostrano solo i propri figli). */
interface FamilyData {
  kids: Kid[];
  familyId: number | null;
  diary: Record<number, DiaryEntry[]>;
  flags: Record<number, DiaryFlags>;
  notices: Notice[];
  replied: number[];
  absences: Record<number, { id: number; day: string; reason: string }>;
}

async function fetchFamily(): Promise<FamilyData> {
  const sb = supabase!;
  const today = todayRome();
  const [k, f, de, df, no, nr, ab] = await Promise.all([
    sb.from('kids').select('id, sec, name, info, family_id').order('id'),
    sb.from('families').select('id').limit(1).maybeSingle(),
    sb.from('diary_entries').select('kid_id, time, text').eq('day', today).order('time'),
    sb.from('diary_flags').select('kid_id, cacca, nanna').eq('day', today),
    sb.from('notices').select('id, title, body, target, action, done_label, date_label, created_at').order('created_at', { ascending: false }),
    sb.from('notice_replies').select('notice_id'),
    sb.from('family_absences').select('id, kid_id, day, reason').order('created_at')
  ]);
  if (k.error) throw k.error;
  const out: FamilyData = { kids: [], familyId: f.data?.id ?? null, diary: {}, flags: {}, notices: [], replied: [], absences: {} };
  out.kids = (k.data as { id: number; sec: Kid['sec']; name: string; info: Partial<Kid> }[]).map((r) => ({
    eta: '—', nota: '', contatto: '', delega: '—', present: false, ingresso: '—', ...r.info, id: r.id, sec: r.sec, name: r.name
  }));
  for (const r of de.data ?? []) (out.diary[r.kid_id] ??= []).push({ time: r.time, text: r.text });
  for (const r of df.data ?? []) out.flags[r.kid_id] = { cacca: r.cacca, nanna: r.nanna };
  out.notices = (no.data ?? []).map((r) => ({
    id: r.id, title: r.title, body: r.body, target: r.target as NoticeTarget, action: r.action ?? undefined,
    doneLabel: r.done_label ?? undefined, date: r.date_label, fresh: Date.now() - new Date(r.created_at).getTime() < 3 * 86400000
  }));
  out.replied = (nr.data ?? []).map((r) => r.notice_id);
  for (const r of ab.data ?? []) out.absences[r.kid_id] = { id: r.id, day: r.day, reason: r.reason };
  return out;
}

/** Famiglia collegata: tutto da Supabase. Demo: dati di esempio in memoria. Nel browser non si salva niente. */
export function StoreProvider({ children }: { children: ReactNode }) {
  /** Famiglia collegata a Supabase: il suo bambino; altrimenti la famiglia demo. */
  const cloud = useCloud();
  const familyKids = cloud.role === 'family' && cloud.kidIds.length ? cloud.kidIds : [DEMO_CHILD_ID];
  const family = cloud.role === 'family' && !!supabase;
  const [fam, setFam] = useState<FamilyData | null>(null);
  const reload = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (!family) { setFam(null); return; }
    let alive = true;
    const load = () => fetchFamily().then((d) => { if (alive) setFam(d); }, () => {});
    reload.current = load;
    void load();
    const off = subscribeTables('family', ['diary_entries', 'diary_flags', 'notices', 'family_absences', 'kids'], () => void load());
    // Sul telefono l'app installata resta sospesa in background e il canale realtime si perde:
    // quando torna in primo piano (o torna la rete) rileggiamo, così avvisi e diario arrivati intanto compaiono.
    const wake = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    return () => {
      alive = false; off(); reload.current = null;
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, [family, cloud.userId]);
  const allKids = fam?.kids.length ? fam.kids : INITIAL_KIDS;
  const kids = allKids.filter((k) => familyKids.includes(k.id));
  const [picked, setPicked] = useState<number | null>(null);
  const childId = picked != null && familyKids.includes(picked) ? picked : familyKids[0];
  const child = allKids.find((k) => k.id === childId) ?? INITIAL_KIDS.find((k) => k.id === DEMO_CHILD_ID)!;
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [absence, setAbsence] = useState<Absence | null>(null);
  /** Avvisi di pagamento: la famiglia vede i propri (se in NestApp la sezione Rette è visibile). */
  const { notices: allNotices } = usePaymentNotices();
  /** Condivise con NestIN: quando la segreteria emette le fatture, compaiono qui senza ricaricare. */
  const { invoices: issued } = useIssuedInvoices();
  const invoices = useMemo(
    () => Object.keys(issued).sort().reverse().flatMap((m) => issued[m].filter((i) => i.kidId === child.id)),
    [issued, child.id]
  );
  const [seen, setSeen] = useState<string[]>(() => invoices.map((i) => i.monthKey));
  const newInvoices = invoices.map((i) => i.monthKey).filter((m) => !seen.includes(m));
  const [paySeen, setPaySeen] = usePref<string[]>(PAY_SEEN_PREF, []);
  const today = todayRome();
  const toPay = Object.values(allNotices).filter((n) => n.status === 'sent' && familyKids.includes(n.kidId)
    && !issued[n.monthKey]?.some((i) => i.kidId === n.kidId));
  const unseenPay = toPay.filter((n) => !paySeen.includes(payKey(n, today)));
  const unseenPayKids = [...new Set(unseenPay.map((n) => n.kidId))];

  const value = useMemo<Store>(
    () => ({
      child,
      kids: kids.length ? kids : [child],
      selectChild: setPicked,
      diary: fam ? fam.diary[child.id] ?? [] : INITIAL_DIARY[child.id] ?? [],
      diaryFlags: (fam ? fam.flags[child.id] : INITIAL_DIARY_FLAGS[child.id]) ?? NO_DIARY_FLAGS,
      notices: (fam ? fam.notices : INITIAL_NOTICES).filter((n) => noticeVisibleTo(n.target, child.sec)),
      done: fam ? { ...Object.fromEntries(fam.replied.map((id) => [id, true])), ...done } : done,
      markDone: (id) => {
        setDone((d) => ({ ...d, [id]: true }));
        // Attenzione: le query di Supabase partono solo con .then()/await, un "void query" non manda niente.
        if (fam?.familyId != null) {
          void supabase!.from('notice_replies').upsert({ notice_id: id, family_id: fam.familyId }, { ignoreDuplicates: true })
            .then(({ error }) => { if (error) setDone((d) => { const n = { ...d }; delete n[id]; return n; }); });
        }
      },
      absence: fam ? fam.absences[child.id] ?? null : absence,
      sendAbsence: (a) => {
        if (fam) { void supabase!.from('family_absences').insert({ kid_id: child.id, day: a.day, reason: a.reason }).then(() => undefined); return; }
        setAbsence(a);
      },
      clearAbsence: () => {
        const cur = fam?.absences[child.id];
        if (cur) { void supabase!.from('family_absences').delete().eq('id', cur.id).then(() => undefined); return; }
        setAbsence(null);
      },
      payNotices: Object.values(allNotices)
        .filter((n) => n.kidId === child.id && !issued[n.monthKey]?.some((i) => i.kidId === child.id))
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
      invoices,
      newInvoices,
      markInvoicesSeen: () => setSeen(invoices.map((i) => i.monthKey)),
      unseenPayKids,
      markPayNoticesSeen: () => {
        const mine = unseenPay.filter((n) => n.kidId === child.id).map((n) => payKey(n, today));
        if (!mine.length) return;
        // Tiene solo le chiavi degli avvisi ancora da pagare, così la preferenza non cresce all'infinito.
        const live = new Set(toPay.map((n) => payKey(n, today)));
        setPaySeen([...paySeen.filter((k) => live.has(k)), ...mine]);
      },
      refresh: () => reload.current?.() ?? Promise.resolve()
    }),
    [child, familyKids.join(','), fam, done, absence, allNotices, issued, invoices, seen, paySeen, today]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
