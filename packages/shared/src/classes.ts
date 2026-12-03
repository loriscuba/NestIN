import { useEffect, useSyncExternalStore } from 'react';
import { INITIAL_KIDS, SECTIONS, SECTION_IDS } from './data';
import type { SectionId } from './types';
import { subscribeTables, supabase, useCloud } from './cloud';

/**
 * Classi composte da bambini e maestre associate alle classi o ai singoli bambini.
 * Il modo (per classe / per bambino) lo sceglie l'Amministratore in Impostazioni.
 *
 * Senza accesso: tutto nel browser (localStorage, condiviso con NestApp).
 * Personale collegato: da Supabase (tabelle classes, class_kids, teacher_links, school_prefs);
 * scrive solo l'Amministratore, le insegnanti leggono (regole RLS).
 */
export type AssignMode = 'class' | 'kid';
export const ASSIGN_MODE_LABEL: Record<AssignMode, string> = { class: 'Per classe', kid: 'Per singolo bambino' };

export interface SchoolClass { id: number; name: string; sec?: SectionId; kidIds: number[] }
/** Maestra: nella demo id inventato ("demo-…"), con l'accesso l'id utente Supabase. */
export interface Teacher { id: string; name: string }
/** Collegamento maestra → classe oppure maestra → bambino. */
export interface TeacherLink { teacherId: string; classId?: number; kidId?: number }
export interface ClassesState { mode: AssignMode; classes: SchoolClass[]; links: TeacherLink[] }

/** Maestre di esempio per la demo senza accesso (nomi inventati). */
export const DEMO_TEACHERS: Teacher[] = [
  { id: 'demo-anna', name: 'Maestra Anna' },
  { id: 'demo-bea', name: 'Maestra Beatrice' },
  { id: 'demo-carla', name: 'Maestra Carla' }
];

const INITIAL: ClassesState = {
  mode: 'class',
  classes: SECTION_IDS.map((sec, i) => ({
    id: i + 1, name: SECTIONS[sec].name, sec, kidIds: INITIAL_KIDS.filter((k) => k.sec === sec).map((k) => k.id)
  })),
  links: [
    { teacherId: 'demo-anna', classId: 1 },
    { teacherId: 'demo-bea', classId: 2 },
    { teacherId: 'demo-carla', classId: 3 }
  ]
};

const KEY = 'nestin.classes.v1';
const ME_KEY = 'nestin.meTeacher.v1';

const loadLocal = (): ClassesState => {
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...INITIAL, ...JSON.parse(raw) }; } catch { /* ignore */ }
  return INITIAL;
};

/** Stato unico per tutta l'app (più pagine, stessi dati). */
let state: ClassesState = loadLocal();
/** 'local' = browser; 'admin' / 'teacher' = dati da Supabase. */
let source = 'local' as 'local' | 'admin' | 'teacher' | 'family';
let teachers: Teacher[] = DEMO_TEACHERS;
let cloudError = null as string | null;
const listeners = new Set<() => void>();
let snapshot: { state: ClassesState; teachers: Teacher[]; source: typeof source; cloudError: string | null } = { state, teachers, source, cloudError };
const emit = () => { snapshot = { state, teachers, source, cloudError }; listeners.forEach((l) => l()); };
const setState = (s: ClassesState) => {
  state = s;
  if (source === 'local') { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
  emit();
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (source === 'local' && (e.key === KEY || e.key === null)) { state = loadLocal(); emit(); }
  });
}

async function fetchCloud(role: 'admin' | 'teacher' | 'family', userId: string, myName?: string) {
  const sb = supabase!;
  // La famiglia (NestApp) vede solo le classi dei propri figli: niente maestre né impostazioni.
  const none = Promise.resolve({ data: [] as { teacher_id: string; class_id: number | null; kid_id: number | null }[], error: null });
  const [c, ck, tl, p] = await Promise.all([
    sb.from('classes').select('id, name, sec').order('id'),
    sb.from('class_kids').select('class_id, kid_id'),
    role === 'family' ? none : sb.from('teacher_links').select('teacher_id, class_id, kid_id'),
    role === 'family' ? Promise.resolve({ data: null, error: null }) : sb.from('school_prefs').select('teacher_assign').eq('id', 1).maybeSingle()
  ]);
  for (const r of [c, ck, tl, p]) if (r.error) throw r.error;
  const classes: SchoolClass[] = c.data!.map((r) => ({
    id: r.id, name: r.name, sec: (r.sec ?? undefined) as SectionId | undefined,
    kidIds: ck.data!.filter((x) => x.class_id === r.id).map((x) => x.kid_id)
  }));
  const links: TeacherLink[] = tl.data!.map((r) => ({ teacherId: r.teacher_id, classId: r.class_id ?? undefined, kidId: r.kid_id ?? undefined }));
  let list: Teacher[] = role === 'family' ? [] : [{ id: userId, name: myName || 'Io' }];
  if (role === 'admin') {
    const s = await sb.from('staff').select('user_id, name, email, role, active').order('name');
    if (s.error) throw s.error;
    list = s.data.filter((x) => x.active && x.role === 'teacher').map((x) => ({ id: x.user_id, name: x.name || x.email || 'Insegnante' }));
  }
  return { state: { mode: (p.data?.teacher_assign ?? 'class') as AssignMode, classes, links }, teachers: list };
}

/**
 * Da montare una volta (App di NestIN e di NestApp): collega le classi a Supabase quando il personale
 * o una famiglia hanno fatto l'accesso.
 */
export function useClassesCloud() {
  const cloud = useCloud();
  const role = !supabase ? null
    : cloud.role === 'staff' ? (cloud.staffRole === 'admin' ? 'admin' : 'teacher')
      : cloud.role === 'family' ? 'family' : null;
  useEffect(() => {
    if (!role || !cloud.userId) {
      if (source !== 'local') { source = 'local'; teachers = DEMO_TEACHERS; state = loadLocal(); cloudError = null; emit(); }
      return;
    }
    let alive = true;
    const load = () => fetchCloud(role, cloud.userId!, cloud.name).then((r) => {
      if (!alive) return;
      source = role; teachers = r.teachers; state = r.state; cloudError = null; emit();
    }, () => { if (alive) { cloudError = 'Supabase non risponde: classi e maestre dai dati di questo browser.'; emit(); } });
    void load();
    const off = subscribeTables('classes', ['classes', 'class_kids', 'teacher_links', 'school_prefs'], () => void load());
    return () => { alive = false; off(); };
  }, [role, cloud.userId, cloud.name]);
}

/** Esegue la scrittura su Supabase se l'Amministratore è collegato; altrimenti niente (resta nel browser). */
const remote = (fn: (sb: NonNullable<typeof supabase>) => PromiseLike<{ error: unknown }>) => {
  if (source !== 'admin' || !supabase) return;
  Promise.resolve(fn(supabase)).then((r) => {
    if (r.error) { cloudError = 'Non sono riuscito a salvare classi o maestre su Supabase: riprova.'; emit(); }
  }, () => { cloudError = 'Supabase non risponde: riprova.'; emit(); });
};

const sameLink = (a: TeacherLink, b: TeacherLink) => a.teacherId === b.teacherId && a.classId === b.classId && a.kidId === b.kidId;

export const classActions = {
  setMode(mode: AssignMode) {
    setState({ ...state, mode });
    remote((sb) => sb.from('school_prefs').upsert({ id: 1, teacher_assign: mode, updated_at: new Date().toISOString() }));
  },
  addClass(name: string, sec?: SectionId): number {
    const id = Math.max(0, ...state.classes.map((c) => c.id)) + 1;
    setState({ ...state, classes: [...state.classes, { id, name: name.trim(), sec, kidIds: [] }] });
    remote((sb) => sb.from('classes').insert({ id, name: name.trim(), sec: sec ?? null }));
    return id;
  },
  renameClass(id: number, name: string) {
    if (!name.trim()) return;
    setState({ ...state, classes: state.classes.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)) });
    remote((sb) => sb.from('classes').update({ name: name.trim() }).eq('id', id));
  },
  removeClass(id: number) {
    setState({ ...state, classes: state.classes.filter((c) => c.id !== id), links: state.links.filter((l) => l.classId !== id) });
    remote((sb) => sb.from('classes').delete().eq('id', id));
  },
  /** Mette (on) o toglie (off) dei bambini da una classe; un bambino sta in una sola classe, quindi viene spostato. */
  setKids(classId: number, kidIds: number[], on: boolean) {
    const classes = state.classes.map((c) => {
      if (c.id === classId) return { ...c, kidIds: on ? [...new Set([...c.kidIds, ...kidIds])] : c.kidIds.filter((k) => !kidIds.includes(k)) };
      return on ? { ...c, kidIds: c.kidIds.filter((k) => !kidIds.includes(k)) } : c;
    });
    setState({ ...state, classes });
    remote(async (sb) => {
      const del = await sb.from('class_kids').delete().in('kid_id', kidIds);
      if (del.error || !on) return del;
      return sb.from('class_kids').insert(kidIds.map((k) => ({ class_id: classId, kid_id: k })));
    });
  },
  /** Associa o toglie una maestra a una classe o a un bambino. */
  setLink(link: TeacherLink, on: boolean) {
    const has = state.links.some((l) => sameLink(l, link));
    if (on === has) return;
    setState({ ...state, links: on ? [...state.links, link] : state.links.filter((l) => !sameLink(l, link)) });
    remote((sb) => {
      if (on) return sb.from('teacher_links').insert({ teacher_id: link.teacherId, class_id: link.classId ?? null, kid_id: link.kidId ?? null });
      let q = sb.from('teacher_links').delete().eq('teacher_id', link.teacherId);
      q = link.classId != null ? q.eq('class_id', link.classId) : q.is('class_id', null);
      q = link.kidId != null ? q.eq('kid_id', link.kidId) : q.is('kid_id', null);
      return q;
    });
  }
};

export function useClasses() {
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => snapshot, () => snapshot);
  return { ...s.state, teachers: s.teachers, source: s.source, cloudError: s.cloudError, ...classActions };
}

/** Classe di un bambino (se c'è). */
export const classOfKid = (s: ClassesState, kidId: number): SchoolClass | undefined => s.classes.find((c) => c.kidIds.includes(kidId));

/** Bambini seguiti da una maestra, secondo il modo scelto in Impostazioni. */
export function kidsOfTeacher(s: ClassesState, teacherId: string): number[] {
  const mine = s.links.filter((l) => l.teacherId === teacherId);
  if (s.mode === 'kid') return [...new Set(mine.flatMap((l) => (l.kidId != null ? [l.kidId] : [])))];
  const ids = new Set(mine.flatMap((l) => (l.classId != null ? [l.classId] : [])));
  return [...new Set(s.classes.filter((c) => ids.has(c.id)).flatMap((c) => c.kidIds))];
}

/** Classi di una maestra: quelle associate (per classe) o quelle dei suoi bambini (per bambino). */
export function classesOfTeacher(s: ClassesState, teacherId: string): SchoolClass[] {
  if (s.mode === 'class') {
    const ids = new Set(s.links.filter((l) => l.teacherId === teacherId && l.classId != null).map((l) => l.classId));
    return s.classes.filter((c) => ids.has(c.id));
  }
  const kids = new Set(kidsOfTeacher(s, teacherId));
  return s.classes.filter((c) => c.kidIds.some((k) => kids.has(k)));
}

/** Maestre di un bambino (per mostrarle alla famiglia o in segreteria). */
export function teachersOfKid(s: ClassesState, kidId: number): string[] {
  const cls = classOfKid(s, kidId);
  return [...new Set(s.links.filter((l) => (s.mode === 'kid' ? l.kidId === kidId : cls && l.classId === cls.id)).map((l) => l.teacherId))];
}

/** Nella demo senza accesso, quale maestra sta usando NestIN (vista Insegnante). */
export const loadMeTeacher = (): string => {
  try { return localStorage.getItem(ME_KEY) || DEMO_TEACHERS[0].id; } catch { return DEMO_TEACHERS[0].id; }
};
export const saveMeTeacher = (id: string) => { try { localStorage.setItem(ME_KEY, id); } catch { /* ignore */ } };
