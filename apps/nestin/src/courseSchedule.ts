import { SECTIONS, type ClassesState, type Course } from '@nestin/shared';

/** Giorni della settimana (ISO: 1 = lunedì … 7 = domenica). */
export const WEEKDAYS = [
  { n: 1, short: 'Lun', name: 'lunedì' }, { n: 2, short: 'Mar', name: 'martedì' }, { n: 3, short: 'Mer', name: 'mercoledì' },
  { n: 4, short: 'Gio', name: 'giovedì' }, { n: 5, short: 'Ven', name: 'venerdì' }, { n: 6, short: 'Sab', name: 'sabato' },
  { n: 7, short: 'Dom', name: 'domenica' }
];

/** Giorno della settimana di oggi in Italia (1 = lunedì … 7 = domenica). */
export function todayWeekday(): number {
  const d = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', weekday: 'short' }).format(new Date());
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(d) + 1;
}
export const weekdayName = (n: number): string => WEEKDAYS.find((d) => d.n === n)?.name ?? '';

/** Orario, es. "16:30–17:30" (vuoto se non c'è). */
export const courseTime = (c: Course): string => (c.start ? (c.end ? `${c.start}–${c.end}` : `dalle ${c.start}`) : '');

/** Giorni e orario, es. "Mar, Gio · 16:30–17:30". */
export function courseWhen(c: Course): string {
  const days = (c.days ?? []).map((n) => WEEKDAYS.find((d) => d.n === n)?.short).filter(Boolean).join(', ');
  return [days, courseTime(c)].filter(Boolean).join(' · ');
}

/** Per chi è il corso: sezione o classe (vuoto = tutti). */
export function courseFor(c: Course, cls: Pick<ClassesState, 'classes'>): string {
  if (c.classId != null) return cls.classes.find((x) => x.id === c.classId)?.name ?? '';
  if (c.sec) return SECTIONS[c.sec]?.name ?? '';
  return '';
}

/** Corsi del giorno indicato, in ordine di orario. */
export const coursesOn = (courses: Course[], weekday: number): Course[] =>
  courses.filter((c) => c.days?.includes(weekday)).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
