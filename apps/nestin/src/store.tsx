import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_PAYERS, useSchoolBilling,
  type Course, type Payer, type SchoolBilling,
  COSTI_DEFAULT, DEMO_DATE_SHORT, INITIAL_ABSENCES_MON, INITIAL_DIARY, INITIAL_DIARY_FLAGS, INITIAL_KIDS, INITIAL_NOTICES, INITIAL_PAY, MEAL_COST_DEFAULT,
  type DiaryEntry, type DiaryFlags, type Kid, type Notice, type NoticeTarget, type PayStatus
} from '@nestin/shared';
import { SECTION_IDS, buildInvoices, monthOf, supabase, useCloud, useIssuedInvoices, type Invoice } from '@nestin/shared';
import type { ImportedInvoice } from './importXml';
import { useCloudCatalog, type CloudCatalog } from './cloudSync';
import { usePerms, type SectionKey } from './permissions';
import { opsWrite, useOpsCloud, type NoticeAsk, type OpsData } from './opsSync';
import { useBillingExtras, type ExtraDraft } from './extrasSync';
import type { BillingExtra, MonthRange } from '@nestin/shared';

export type Role = 'segreteria' | 'maestra';

const nowIngresso = (): string =>
  new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

interface Store {
  role: Role;
  setRole: (r: Role) => void;
  /** L'utente corrente vede questa sezione? (permessi del ruolo + moduli accesi) */
  can: (key: SectionKey) => boolean;
  kids: Kid[];
  togglePresent: (id: number) => void;
  allPresent: (sec: Kid['sec']) => void;
  pay: Record<number, PayStatus>;
  markPaid: (id: number) => void;
  reminded: Record<number, boolean>;
  remindAll: () => void;
  attGen: boolean;
  genAtt: () => void;
  absMon: Record<number, boolean>;
  toggleAbsMon: (id: number) => void;
  costoPasto: string;
  setCostoPasto: (v: string) => void;
  costi: typeof COSTI_DEFAULT;
  setCosto: (k: keyof typeof COSTI_DEFAULT, v: string) => void;
  notices: Notice[];
  sendNotice: (title: string, body: string, target: NoticeTarget, ask?: NoticeAsk) => void;
  deleteNotice: (id: number) => void;
  diary: Record<number, DiaryEntry[]>;
  addDiary: (kidId: number, text: string) => void;
  diaryFlags: Record<number, DiaryFlags>;
  toggleDiaryFlag: (kidId: number, flag: keyof DiaryFlags) => void;
  courses: Course[];
  saveCourse: (c: Course) => void;
  removeCourse: (id: number) => void;
  enrollments: Record<number, number[]>;
  toggleEnroll: (kidId: number, courseId: number) => void;
  /** Assegna (on) o toglie (off) in un colpo solo uno o più corsi a uno o più bambini */
  setEnroll: (kidIds: number[], courseIds: number[], on: boolean) => void;
  /** Rimpiazza i corsi di un bambino con quelli indicati */
  replaceEnroll: (kidId: number, courseIds: number[]) => void;
  payers: Record<number, Payer>;
  school: SchoolBilling;
  setSchool: (s: SchoolBilling) => void;
  /** Fatture emesse per mese (AAAA-MM → fatture) */
  invoices: Record<string, Invoice[]>;
  generateInvoices: (monthKey: string) => void;
  /** Annulla l'ultimo lotto emesso dell'anno (per correggere e rigenerare) */
  cancelInvoices: (monthKey: string) => void;
  canCancel: (monthKey: string) => boolean;
  /** Prestazioni una tantum (gruppo) e voci manuali (un bambino), fatturate nel mese di competenza */
  extras: BillingExtra[];
  saveExtra: (d: ExtraDraft) => Promise<number | null>;
  removeExtra: (id: number) => Promise<void>;
  /** Pagamenti in tranche: mesi pagati insieme in una sola fattura, per bambino */
  plans: Record<number, MonthRange[]>;
  setPlan: (kidId: number, ranges: MonthRange[]) => Promise<void>;
  /** Fatture che verrebbero emesse per il mese (anteprima, stessi numeri della generazione) */
  previewInvoices: (monthKey: string) => Invoice[];
  /** Crea famiglia, bambino e prestazioni da una fattura XML del gestionale (salvati su Supabase) */
  importInvoice: (data: ImportedInvoice) => Promise<{ kid: Kid; courses: Course[]; existing: boolean }>;
  importedKidIds: number[];
  removeImported: (kidId: number) => Promise<void>;
  /** Solo Amministratore: sposta un bambino in un'altra sezione della scuola. Errore in italiano, oppure null. */
  moveKid: (kidId: number, sec: Kid['sec']) => Promise<string | null>;
  /** Problema di collegamento con Supabase (null se tutto ok) */
  syncError: string | null;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error('StoreProvider mancante');
  return c;
}

/** Con l'accesso i dati arrivano da Supabase; nella demo senza server sono in memoria (ricaricando si riparte dai dati finti). Nel browser non si salva niente. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [demoRole, setRole] = useState<Role>('segreteria');
  /** Con l'accesso il ruolo lo decide l'account (Amministratore/Insegnante); nella demo senza accesso si sceglie dal menu. */
  const cloud = useCloud();
  const role: Role = cloud.role === 'staff' ? (cloud.staffRole === 'admin' ? 'segreteria' : 'maestra') : demoRole;
  const { canRole } = usePerms();
  const can = (key: SectionKey) => canRole(role, key);
  const [kids, setKids] = useState<Kid[]>(INITIAL_KIDS);
  const [pay, setPay] = useState(INITIAL_PAY);
  const [reminded, setReminded] = useState<Record<number, boolean>>({});
  const [attGen, setAttGen] = useState(false);
  const [absMon, setAbsMon] = useState(INITIAL_ABSENCES_MON);
  const [costoPasto, setCostoPasto] = useState(MEAL_COST_DEFAULT);
  const [costi, setCosti] = useState(COSTI_DEFAULT);
  /** Con l'accesso solo le comunicazioni vere (Supabase); quelle di esempio solo nella demo senza accesso. */
  const [notices, setNotices] = useState<Notice[]>([]);
  const [diary, setDiary] = useState(INITIAL_DIARY);
  const [diaryFlags, setDiaryFlags] = useState(INITIAL_DIARY_FLAGS);
  const [courses, setCourses] = useState<Course[]>(INITIAL_COURSES);
  const [enrollments, setEnrollments] = useState<Record<number, number[]>>(INITIAL_ENROLLMENTS);
  const [payers, setPayers] = useState<Record<number, Payer>>(INITIAL_PAYERS);
  /** Dati di chi emette le fatture: su Supabase, condivisi con NestApp. */
  const billing = cloud.role === 'staff' && can('fatturazione');
  const { school, setSchool } = useSchoolBilling(billing);
  /** Fatture emesse: condivise con NestApp (vedi useIssuedInvoices), sopravvivono al ricaricamento. */
  const { invoices, save: setInvoices, syncError: invError } = useIssuedInvoices(billing);
  const { extras, plans, saveExtra, removeExtra, setPlan, error: extrasError } = useBillingExtras(billing);
  const [catError, setCatError] = useState<string | null>(null);
  const [opsError, setOpsError] = useState<string | null>(null);
  /** Presenze di oggi da Supabase (null = demo in memoria: valgono quelle dentro `kids`). */
  const [att, setAtt] = useState<OpsData['attendance'] | null>(null);
  const applyOps = (d: OpsData | null) => {
    if (!d) { setAtt(null); setNotices(INITIAL_NOTICES); return; }
    setAtt(d.attendance); setDiary(d.diary); setDiaryFlags(d.diaryFlags); setAbsMon(d.absMon);
    setPay(d.pay); setReminded(d.reminded); setNotices(d.notices);
    if (d.costoPasto !== undefined) setCostoPasto(d.costoPasto);
    if (d.costi) setCosti(d.costi);
    if (d.attGen !== undefined) setAttGen(d.attGen);
  };
  /** Personale collegato: presenze, diario, pasti, rette, comunicazioni e costi stanno su Supabase. */
  const live = useOpsCloud(applyOps, setOpsError);
  /** Scrive su Supabase; se non riesce lo dice (la rilettura in tempo reale riallinea lo schermo). */
  const save = (p: PromiseLike<{ error: unknown }>, what: string) => {
    if (!live) return;
    Promise.resolve(p).then((r) => setOpsError(r.error ? `Non sono riuscito a salvare ${what} su Supabase: forse il tuo ruolo non ha questa sezione.` : null),
      () => setOpsError(`Non sono riuscito a salvare ${what} su Supabase: riprova.`));
  };
  /** Costo pasto e costi mensili: si salvano mezzo secondo dopo l'ultima modifica. */
  const debounce = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const saveLater = (key: 'meal_cost' | 'costs', section: string, value: unknown) => {
    if (!live) return;
    clearTimeout(debounce.current[key]);
    debounce.current[key] = setTimeout(() => save(opsWrite.setting(key, section, value), 'il valore'), 500);
  };
  const kidsView = useMemo(
    () => (att ? kids.map((k) => ({ ...k, present: att[k.id]?.present ?? false, ingresso: att[k.id]?.ingresso ?? '—' })) : kids),
    [kids, att]
  );
  /** Personale collegato: anagrafica, listino e iscrizioni da Supabase (nel browser non si salva niente). */
  const applyCloud = (c: Partial<CloudCatalog>) => {
    if (c.kids) setKids(c.kids);
    if (c.payers) setPayers(c.payers);
    if (c.courses) setCourses(c.courses);
    if (c.enrollments) setEnrollments(c.enrollments);
  };
  const reloadCatalog = useCloudCatalog(courses, enrollments, applyCloud, setCatError, can('corsi') || can('fatturazione'));
  /** Amministratore collegato: le famiglie importate da XML vanno scritte su Supabase. */
  const cloudAdmin = billing && !!supabase;

  /** Ultimo numero di fattura usato nell'anno (la numerazione riparte a gennaio). */
  const lastSeq = (year: number): number =>
    Math.max(0, ...Object.values(invoices).flat().filter((i) => i.date.startsWith(String(year))).map((i) => i.seq));
  const previewInvoices = (monthKey: string): Invoice[] =>
    buildInvoices(monthKey, kids, enrollments, courses, payers, school, Math.max(lastSeq(monthOf(monthKey).year) + 1, school.firstNumber || 1), { extras, plans });
  const canCancel = (monthKey: string): boolean => {
    const batch = invoices[monthKey];
    if (!batch?.length) return false;
    return batch[batch.length - 1].seq === lastSeq(monthOf(monthKey).year);
  };

  const value = useMemo<Store>(
    () => ({
      role, setRole, can, kids: kidsView,
      togglePresent: (id) => {
        if (att) {
          const present = !att[id]?.present;
          const row = { present, ingresso: present ? nowIngresso() : '—' };
          setAtt({ ...att, [id]: row });
          save(opsWrite.attendance([{ kid_id: id, ...row }]), 'la presenza');
          return;
        }
        setKids((ks) => ks.map((k) => (k.id === id ? { ...k, present: !k.present, ingresso: !k.present ? '08:45' : '—' } : k)));
      },
      allPresent: (sec) => {
        if (att) {
          const rows = kidsView.filter((k) => k.sec === sec && !k.present).map((k) => ({ kid_id: k.id, present: true, ingresso: nowIngresso() }));
          if (!rows.length) return;
          setAtt({ ...att, ...Object.fromEntries(rows.map((r) => [r.kid_id, { present: true, ingresso: r.ingresso }])) });
          save(opsWrite.attendance(rows), 'le presenze');
          return;
        }
        setKids((ks) => ks.map((k) => (k.sec === sec && !k.present ? { ...k, present: true, ingresso: '08:45' } : k)));
      },
      pay,
      markPaid: (id) => {
        setPay((p) => ({ ...p, [id]: 'paid' }));
        save(opsWrite.fees([{ kid_id: id, status: 'paid', reminded: !!reminded[id] }]), 'il pagamento');
      },
      reminded,
      remindAll: () => {
        const todo = kids.filter((k) => pay[k.id] !== 'paid');
        setReminded(Object.fromEntries(todo.map((k) => [k.id, true])));
        save(opsWrite.fees(todo.map((k) => ({ kid_id: k.id, status: pay[k.id] ?? 'wait', reminded: true }))), 'i promemoria');
      },
      attGen, genAtt: () => { setAttGen(true); save(opsWrite.setting('attestazioni', 'rette', true), 'le attestazioni'); },
      absMon, toggleAbsMon: (id) => {
        const absent = !absMon[id];
        setAbsMon((a) => ({ ...a, [id]: absent }));
        save(opsWrite.mealAbsence(id, absent), "l'assenza");
      },
      costoPasto, setCostoPasto: (v) => { setCostoPasto(v); saveLater('meal_cost', 'pasti', v); },
      costi, setCosto: (k, v) => { const next = { ...costi, [k]: v }; setCosti(next); saveLater('costs', 'economico', next); },
      notices,
      sendNotice: (title, body, target, ask) => {
        if (live) { save(opsWrite.notice(title, body, target, ask), 'la comunicazione'); return; }
        setNotices((n) => [{ id: Date.now(), title, body, target, date: DEMO_DATE_SHORT, fresh: true, action: ask?.action, doneLabel: ask?.done, replies: 0 }, ...n]);
      },
      deleteNotice: (id) => {
        if (live) { save(opsWrite.noticeDelete(id), 'la cancellazione'); return; }
        setNotices((n) => n.filter((x) => x.id !== id));
      },
      diary,
      addDiary: (kidId, text) => {
        if (live) { save(opsWrite.diaryAdd(kidId, text), "l'annotazione"); return; }
        setDiary((d) => ({ ...d, [kidId]: [...(d[kidId] ?? []), { time: '14:30', text }] }));
      },
      diaryFlags,
      toggleDiaryFlag: (kidId, flag) => {
        const cur = diaryFlags[kidId] ?? { cacca: false, nanna: false };
        const next = { ...cur, [flag]: !cur[flag] };
        setDiaryFlags((f) => ({ ...f, [kidId]: next }));
        save(opsWrite.diaryFlags(kidId, next), 'il diario');
      },
      courses,
      saveCourse: (c) => setCourses((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c])),
      removeCourse: (id) => {
        setCourses((cs) => cs.filter((c) => c.id !== id));
        setEnrollments((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.filter((c) => c !== id)])));
      },
      enrollments,
      toggleEnroll: (kidId, courseId) =>
        setEnrollments((e) => {
          const cur = e[kidId] ?? [];
          return { ...e, [kidId]: cur.includes(courseId) ? cur.filter((c) => c !== courseId) : [...cur, courseId] };
        }),
      setEnroll: (kidIds, courseIds, on) =>
        setEnrollments((e) => {
          const next = { ...e };
          for (const k of kidIds) {
            const cur = next[k] ?? [];
            next[k] = on ? [...cur, ...courseIds.filter((c) => !cur.includes(c))] : cur.filter((c) => !courseIds.includes(c));
          }
          return next;
        }),
      replaceEnroll: (kidId, courseIds) => setEnrollments((e) => ({ ...e, [kidId]: [...courseIds] })),
      payers,
      school, setSchool,
      invoices,
      generateInvoices: (monthKey) => {
        if (invoices[monthKey]?.length) return;
        const batch = previewInvoices(monthKey);
        if (!batch.length) return;
        setInvoices((inv) => (inv[monthKey]?.length ? inv : { ...inv, [monthKey]: batch }));
      },
      cancelInvoices: (monthKey) => {
        if (!canCancel(monthKey)) return;
        setInvoices((inv) => {
          const next = { ...inv };
          delete next[monthKey];
          return next;
        });
      },
      canCancel,
      extras, saveExtra, removeExtra, plans, setPlan, previewInvoices,
      importedKidIds: kids.filter((k) => k.importato).map((k) => k.id),
      importInvoice: async (data) => {
        const norm = (s: string) => s.trim().toLowerCase();
        // Prestazioni: riusa quelle del listino con lo stesso nome, altrimenti le crea.
        let nextCourseId = Math.max(1000, ...courses.map((c) => c.id)) + 1;
        const newCourses: Course[] = [];
        const used: Course[] = data.services.map((s) => {
          const found = [...courses, ...newCourses].find((c) => norm(c.name) === norm(s.name));
          if (found) return found;
          const c: Course = { id: nextCourseId++, name: s.name, price: s.price, hours: 1, desc: `Importato dalla fattura ${data.numero}` };
          newCourses.push(c);
          return c;
        });
        const courseIds = used.map((c) => c.id);
        const same = Object.entries(payers).find(([, p]) => p.cf && p.cf.toUpperCase() === data.payer.cf.toUpperCase());
        const existingKid = same ? kids.find((k) => k.id === Number(same[0])) : undefined;
        const kid: Kid = existingKid ?? {
          id: Math.max(1000, ...kids.map((k) => k.id)) + 1, sec: SECTION_IDS[SECTION_IDS.length - 1], name: data.payer.name, eta: '—',
          nota: '', contatto: data.payer.name, delega: '—', present: false, ingresso: '—', soloCorsi: true, importato: true
        };
        const enr = [...new Set([...(enrollments[kid.id] ?? []), ...courseIds])];
        if (cloudAdmin) {
          // Tutto su Supabase: famiglia (intestatario), bambino, prestazioni, iscrizioni; poi si rilegge.
          const sb = supabase!;
          if (newCourses.length) {
            const r = await sb.from('courses').upsert(newCourses.map((c) => ({ id: c.id, name: c.name, price: c.price, hours: c.hours, descr: c.desc })));
            if (r.error) throw new Error('Non sono riuscito a salvare la prestazione su Supabase: riprova.');
          }
          if (!existingKid) {
            const f = await sb.from('families').insert({ payer: data.payer }).select('id').single();
            if (f.error) throw new Error('Non sono riuscito a salvare la famiglia su Supabase: riprova.');
            const { id, sec, name, present: _p, ingresso: _i, ...info } = kid;
            const k = await sb.from('kids').insert({ id, sec, name, family_id: f.data.id, info });
            if (k.error) throw new Error('Non sono riuscito a salvare il bambino su Supabase: riprova.');
          }
          const e = await sb.from('enrollments').upsert(courseIds.map((c) => ({ kid_id: kid.id, course_id: c })), { ignoreDuplicates: true });
          if (e.error) throw new Error('Non sono riuscito a salvare le iscrizioni su Supabase: riprova.');
          await reloadCatalog();
          return { kid, courses: used, existing: !!existingKid };
        }
        // Demo senza server: solo in memoria.
        setCourses((cs) => [...cs, ...newCourses]);
        setEnrollments((e) => ({ ...e, [kid.id]: enr }));
        if (!existingKid) { setKids((ks) => [...ks, kid]); setPayers((ps) => ({ ...ps, [kid.id]: data.payer })); }
        return { kid, courses: used, existing: !!existingKid };
      },
      removeImported: async (kidId) => {
        if (cloudAdmin) {
          const sb = supabase!;
          const k = await sb.from('kids').select('family_id').eq('id', kidId).maybeSingle();
          const del = await sb.from('kids').delete().eq('id', kidId);
          if (del.error) { setCatError('Non sono riuscito a rimuovere la famiglia da Supabase: riprova.'); return; }
          // La famiglia creata dall'import se ne va con il suo unico bambino.
          const fam = k.data?.family_id;
          if (fam != null) {
            const others = await sb.from('kids').select('id').eq('family_id', fam);
            if (!others.error && !others.data.length) await sb.from('families').delete().eq('id', fam);
          }
          await reloadCatalog();
          return;
        }
        setKids((ks) => ks.filter((k) => k.id !== kidId));
        setEnrollments((e) => { const n = { ...e }; delete n[kidId]; return n; });
      },
      moveKid: async (kidId, sec) => {
        const prev = kids.find((k) => k.id === kidId)?.sec;
        setKids((ks) => ks.map((k) => (k.id === kidId ? { ...k, sec } : k)));
        if (cloud.role !== 'staff' || !supabase) return null;
        const { data, error } = await supabase.from('kids').update({ sec }).eq('id', kidId).select('id');
        if (error || !data?.length) {
          if (prev) setKids((ks) => ks.map((k) => (k.id === kidId ? { ...k, sec: prev } : k)));
          return 'Non sono riuscito a spostare il bambino: solo l’Amministratore può farlo.';
        }
        await reloadCatalog();
        return null;
      },
      syncError: invError ?? extrasError ?? catError ?? opsError
    }),
    [role, canRole, kids, kidsView, att, live, pay, reminded, attGen, absMon, costoPasto, costi, notices, diary, diaryFlags, courses, enrollments, payers, school, invoices, invError, extras, plans, extrasError, catError, opsError, cloudAdmin, cloud.role]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
