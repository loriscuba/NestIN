import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_PAYERS, useSchoolBilling,
  type Course, type Payer, type SchoolBilling,
  COSTI_DEFAULT, DEMO_DATE_SHORT, INITIAL_ABSENCES_MON, INITIAL_DIARY, INITIAL_DIARY_FLAGS, INITIAL_KIDS, INITIAL_NOTICES, INITIAL_PAY, MEAL_COST_DEFAULT,
  type DiaryEntry, type DiaryFlags, type Kid, type Notice, type NoticeTarget, type PayStatus
} from '@nestin/shared';
import { buildInvoices, isAdmin, monthOf, supabase, useCloud, useIssuedInvoices, type Invoice } from '@nestin/shared';
import type { ImportedInvoice } from './importXml';
import { useCloudCatalog, type CloudCatalog } from './cloudSync';

export type Role = 'segreteria' | 'maestra';

interface Store {
  role: Role;
  setRole: (r: Role) => void;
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
  sendNotice: (title: string, body: string, target: NoticeTarget) => void;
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
  /** Crea famiglia, bambino e prestazioni da una fattura XML del gestionale (salvati su Supabase) */
  importInvoice: (data: ImportedInvoice) => Promise<{ kid: Kid; courses: Course[]; existing: boolean }>;
  importedKidIds: number[];
  removeImported: (kidId: number) => Promise<void>;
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
  const [kids, setKids] = useState<Kid[]>(INITIAL_KIDS);
  const [pay, setPay] = useState(INITIAL_PAY);
  const [reminded, setReminded] = useState<Record<number, boolean>>({});
  const [attGen, setAttGen] = useState(false);
  const [absMon, setAbsMon] = useState(INITIAL_ABSENCES_MON);
  const [costoPasto, setCostoPasto] = useState(MEAL_COST_DEFAULT);
  const [costi, setCosti] = useState(COSTI_DEFAULT);
  const [notices, setNotices] = useState(INITIAL_NOTICES);
  const [diary, setDiary] = useState(INITIAL_DIARY);
  const [diaryFlags, setDiaryFlags] = useState(INITIAL_DIARY_FLAGS);
  const [courses, setCourses] = useState<Course[]>(INITIAL_COURSES);
  const [enrollments, setEnrollments] = useState<Record<number, number[]>>(INITIAL_ENROLLMENTS);
  const [payers, setPayers] = useState<Record<number, Payer>>(INITIAL_PAYERS);
  /** Dati di chi emette le fatture: su Supabase, condivisi con NestApp. */
  const { school, setSchool } = useSchoolBilling();
  /** Fatture emesse: condivise con NestApp (vedi useIssuedInvoices), sopravvivono al ricaricamento. */
  const { invoices, save: setInvoices, syncError: invError } = useIssuedInvoices();
  const [catError, setCatError] = useState<string | null>(null);
  /** Personale collegato: anagrafica, listino e iscrizioni da Supabase (nel browser non si salva niente). */
  const applyCloud = (c: Partial<CloudCatalog>) => {
    if (c.kids) setKids(c.kids);
    if (c.payers) setPayers(c.payers);
    if (c.courses) setCourses(c.courses);
    if (c.enrollments) setEnrollments(c.enrollments);
  };
  const reloadCatalog = useCloudCatalog(courses, enrollments, applyCloud, setCatError);
  /** Amministratore collegato: le famiglie importate da XML vanno scritte su Supabase. */
  const cloudAdmin = isAdmin(cloud) && !!supabase;

  /** Ultimo numero di fattura usato nell'anno (la numerazione riparte a gennaio). */
  const lastSeq = (year: number): number =>
    Math.max(0, ...Object.values(invoices).flat().filter((i) => i.date.startsWith(String(year))).map((i) => i.seq));
  const canCancel = (monthKey: string): boolean => {
    const batch = invoices[monthKey];
    if (!batch?.length) return false;
    return batch[batch.length - 1].seq === lastSeq(monthOf(monthKey).year);
  };

  const value = useMemo<Store>(
    () => ({
      role, setRole, kids,
      togglePresent: (id) => setKids((ks) => ks.map((k) => (k.id === id ? { ...k, present: !k.present, ingresso: !k.present ? '08:45' : '—' } : k))),
      allPresent: (sec) => setKids((ks) => ks.map((k) => (k.sec === sec && !k.present ? { ...k, present: true, ingresso: '08:45' } : k))),
      pay,
      markPaid: (id) => setPay((p) => ({ ...p, [id]: 'paid' })),
      reminded,
      remindAll: () => setReminded(Object.fromEntries(kids.filter((k) => pay[k.id] !== 'paid').map((k) => [k.id, true]))),
      attGen, genAtt: () => setAttGen(true),
      absMon, toggleAbsMon: (id) => setAbsMon((a) => ({ ...a, [id]: !a[id] })),
      costoPasto, setCostoPasto,
      costi, setCosto: (k, v) => setCosti((c) => ({ ...c, [k]: v })),
      notices,
      sendNotice: (title, body, target) => setNotices((n) => [{ id: Date.now(), title, body, target, date: DEMO_DATE_SHORT, fresh: true }, ...n]),
      diary,
      addDiary: (kidId, text) => setDiary((d) => ({ ...d, [kidId]: [...(d[kidId] ?? []), { time: '14:30', text }] })),
      diaryFlags,
      toggleDiaryFlag: (kidId, flag) =>
        setDiaryFlags((f) => {
          const cur = f[kidId] ?? { cacca: false, nanna: false };
          return { ...f, [kidId]: { ...cur, [flag]: !cur[flag] } };
        }),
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
        const batch = buildInvoices(monthKey, kids, enrollments, courses, payers, school, Math.max(lastSeq(monthOf(monthKey).year) + 1, school.firstNumber || 1));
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
          id: Math.max(1000, ...kids.map((k) => k.id)) + 1, sec: 'ocean', name: data.payer.name, eta: '—',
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
      syncError: invError ?? catError
    }),
    [role, kids, pay, reminded, attGen, absMon, costoPasto, costi, notices, diary, diaryFlags, courses, enrollments, payers, school, invoices, invError, catError, cloudAdmin]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
