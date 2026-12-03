import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  INITIAL_COURSES, INITIAL_ENROLLMENTS, INITIAL_PAYERS, useSchoolBilling,
  type Course, type Payer, type SchoolBilling,
  COSTI_DEFAULT, DEMO_DATE_SHORT, INITIAL_ABSENCES_MON, INITIAL_DIARY, INITIAL_DIARY_FLAGS, INITIAL_KIDS, INITIAL_NOTICES, INITIAL_PAY, MEAL_COST_DEFAULT,
  type DiaryEntry, type DiaryFlags, type Kid, type Notice, type NoticeTarget, type PayStatus
} from '@nestin/shared';
import { buildInvoices, monthOf, useCloud, useIssuedInvoices, type Invoice } from '@nestin/shared';
import { loadImports, saveImports, type ImportedInvoice, type LocalImports } from './importXml';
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
  /** Crea famiglia, bambino e prestazioni da una fattura XML del gestionale (salvati solo in questo browser) */
  importInvoice: (data: ImportedInvoice) => { kid: Kid; courses: Course[]; existing: boolean };
  importedKidIds: number[];
  removeImported: (kidId: number) => void;
  /** Problema di collegamento con Supabase (null se tutto ok) */
  syncError: string | null;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error('StoreProvider mancante');
  return c;
}

/** Stato in memoria (ricaricando si riparte dai dati finti), tranne le fatture emesse che sono condivise con NestApp. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [demoRole, setRole] = useState<Role>('segreteria');
  /** Con l'accesso il ruolo lo decide l'account (Amministratore/Insegnante); nella demo senza accesso si sceglie dal menu. */
  const cloud = useCloud();
  const role: Role = cloud.role === 'staff' ? (cloud.staffRole === 'admin' ? 'segreteria' : 'maestra') : demoRole;
  const [imports, setImports] = useState<LocalImports>(loadImports);
  const [kids, setKids] = useState<Kid[]>(() => [...INITIAL_KIDS, ...imports.kids]);
  const [pay, setPay] = useState(INITIAL_PAY);
  const [reminded, setReminded] = useState<Record<number, boolean>>({});
  const [attGen, setAttGen] = useState(false);
  const [absMon, setAbsMon] = useState(INITIAL_ABSENCES_MON);
  const [costoPasto, setCostoPasto] = useState(MEAL_COST_DEFAULT);
  const [costi, setCosti] = useState(COSTI_DEFAULT);
  const [notices, setNotices] = useState(INITIAL_NOTICES);
  const [diary, setDiary] = useState(INITIAL_DIARY);
  const [diaryFlags, setDiaryFlags] = useState(INITIAL_DIARY_FLAGS);
  const [courses, setCourses] = useState<Course[]>(() => [...INITIAL_COURSES, ...imports.courses]);
  const [enrollments, setEnrollments] = useState<Record<number, number[]>>(() => ({ ...INITIAL_ENROLLMENTS, ...imports.enrollments }));
  const [payers, setPayers] = useState<Record<number, Payer>>(() => ({ ...INITIAL_PAYERS, ...imports.payers }));
  /** Dati di chi emette le fatture: salvati nel browser, condivisi con NestApp. */
  const { school, setSchool } = useSchoolBilling();
  /** Fatture emesse: condivise con NestApp (vedi useIssuedInvoices), sopravvivono al ricaricamento. */
  const { invoices, save: setInvoices, syncError: invError } = useIssuedInvoices();
  const [catError, setCatError] = useState<string | null>(null);
  /** Gestore collegato: anagrafica, listino e iscrizioni da Supabase (i dati importati da XML restano solo nel browser). */
  const applyCloud = (c: Partial<CloudCatalog>) => {
    const byId = <T extends { id: number }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
    if (c.kids) setKids(byId(c.kids, imports.kids));
    if (c.payers) setPayers({ ...c.payers, ...imports.payers });
    if (c.courses) setCourses(byId(c.courses, imports.courses));
    if (c.enrollments) setEnrollments({ ...c.enrollments, ...imports.enrollments });
  };
  useCloudCatalog(courses, enrollments, applyCloud, setCatError);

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
      importedKidIds: imports.kids.map((k) => k.id),
      importInvoice: (data) => {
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
          nota: '', contatto: data.payer.name, delega: '—', present: false, ingresso: '—', soloCorsi: true
        };
        const enr = [...new Set([...(enrollments[kid.id] ?? []), ...courseIds])];
        setCourses((cs) => [...cs, ...newCourses]);
        setEnrollments((e) => ({ ...e, [kid.id]: enr }));
        if (!existingKid) { setKids((ks) => [...ks, kid]); setPayers((ps) => ({ ...ps, [kid.id]: data.payer })); }
        const imp: LocalImports = {
          kids: existingKid ? imports.kids : [...imports.kids, kid],
          payers: existingKid ? imports.payers : { ...imports.payers, [kid.id]: data.payer },
          courses: [...imports.courses, ...newCourses],
          enrollments: { ...imports.enrollments, [kid.id]: enr }
        };
        setImports(imp); saveImports(imp);
        return { kid, courses: used, existing: !!existingKid };
      },
      removeImported: (kidId) => {
        const imp: LocalImports = {
          ...imports,
          kids: imports.kids.filter((k) => k.id !== kidId),
          payers: Object.fromEntries(Object.entries(imports.payers).filter(([k]) => Number(k) !== kidId)),
          enrollments: Object.fromEntries(Object.entries(imports.enrollments).filter(([k]) => Number(k) !== kidId))
        };
        setImports(imp); saveImports(imp);
        setKids((ks) => ks.filter((k) => k.id !== kidId));
        setEnrollments((e) => { const n = { ...e }; delete n[kidId]; return n; });
      },
      syncError: invError ?? catError
    }),
    [role, kids, pay, reminded, attGen, absMon, costoPasto, costi, notices, diary, diaryFlags, courses, enrollments, payers, school, invoices, imports, invError, catError]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
