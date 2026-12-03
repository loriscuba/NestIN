import { useEffect, useState } from 'react';
import type { Kid, SectionId } from './types';
import { classesOfTeacher, type ClassesState } from './classes';

/** Colloqui genitori-maestra: slot per sezione, prenotazioni con conferma della maestra. */
export type BookingStatus = 'attesa' | 'confermato' | 'rifiutato';
export interface Booking { kidId: number; status: BookingStatus; note?: string }
export interface MeetingSlot {
  id: number;
  /** Sezione (slot creati prima delle classi: li vede la sezione intera) */
  sec: SectionId;
  date: string;
  time: string;
  mins: number;
  booking?: Booking;
  /** Maestra che riceve */
  teacherId?: string;
  teacherName?: string;
  /** Slot per una classe: lo possono prenotare le famiglie dei bambini della classe */
  classId?: number;
  /** Slot per i bambini di una maestra: solo questi bambini possono prenotarlo */
  kidIds?: number[];
}

/** Lo slot è prenotabile dalla famiglia di questo bambino? */
export function slotVisibleTo(s: MeetingSlot, kid: Kid, cls: ClassesState): boolean {
  if (s.kidIds) return s.kidIds.includes(kid.id);
  if (s.classId != null) {
    const c = cls.classes.find((x) => x.id === s.classId);
    return c ? c.kidIds.includes(kid.id) : s.sec === kid.sec;
  }
  return s.sec === kid.sec;
}

/** Bozza di slot da creare (senza id e prenotazione). */
export type SlotDraft = Omit<MeetingSlot, 'id' | 'booking'>;

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Orari di partenza degli slot dentro una fascia (es. 16:30–18:00, 20 min, 5 di pausa → 16:30, 16:55, 17:20). */
export function slotTimes(from: string, to: string, mins: number, gap = 0): string[] {
  if (!from || !to || mins <= 0) return [];
  const out: string[] = [];
  for (let t = toMin(from); t + mins <= toMin(to); t += mins + Math.max(0, gap)) out.push(toTime(t));
  return out;
}

export interface SlotPlan {
  dates: string[];
  ranges: { from: string; to: string }[];
  mins: number;
  gap: number;
}

/** Tutti gli slot del piano (giorni × fasce orarie), in ordine. */
export function planSlots(p: SlotPlan): { date: string; time: string }[] {
  const times = [...new Set(p.ranges.flatMap((r) => slotTimes(r.from, r.to, p.mins, p.gap)))].sort();
  return [...p.dates].sort().flatMap((date) => times.map((time) => ({ date, time })));
}

/** Uno slot nuovo si sovrappone a uno esistente della stessa maestra (o della stessa sezione, se senza maestra)? */
export function overlaps(a: { date: string; time: string; mins: number }, b: { date: string; time: string; mins: number }): boolean {
  if (a.date !== b.date) return false;
  const s1 = toMin(a.time), s2 = toMin(b.time);
  return s1 < s2 + b.mins && s2 < s1 + a.mins;
}

/** "Oggi" della demo (ISO) e preavviso minimo per modificare/annullare. */
export const DEMO_TODAY = '2026-10-02';
export const CHANGE_DAYS = 2;
export const BOOKING_META: Record<BookingStatus, { label: string; cls: string }> = {
  attesa: { label: 'In attesa di conferma', cls: 'warn' },
  confermato: { label: 'Confermato', cls: 'ok' },
  rifiutato: { label: 'Rifiutato', cls: 'bad' }
};

const day = (iso: string) => new Date(iso + 'T00:00:00Z').getTime() / 86400000;
/** Il genitore può modificare/annullare fino a 2 giorni prima del colloquio. */
export const canChange = (s: MeetingSlot): boolean => day(s.date) - day(DEMO_TODAY) >= CHANGE_DAYS;
export const isFree = (s: MeetingSlot): boolean => !s.booking || s.booking.status === 'rifiutato';
export const fmtDate = (iso: string): string =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

const INITIAL: MeetingSlot[] = [
  { id: 1, sec: 'farm', date: '2026-10-03', time: '16:30', mins: 20, booking: { kidId: 2, status: 'confermato' } },
  { id: 2, sec: 'farm', date: '2026-10-07', time: '16:30', mins: 20, booking: { kidId: 3, status: 'attesa' } },
  { id: 3, sec: 'farm', date: '2026-10-07', time: '16:50', mins: 20 },
  { id: 4, sec: 'farm', date: '2026-10-07', time: '17:10', mins: 20 },
  { id: 5, sec: 'farm', date: '2026-10-09', time: '16:30', mins: 20 },
  { id: 6, sec: 'jungle', date: '2026-10-08', time: '16:45', mins: 20 },
  { id: 7, sec: 'ocean', date: '2026-10-08', time: '17:00', mins: 20 }
];

/** Salvato in localStorage: NestIN e NestApp, aperte nello stesso browser, vedono gli stessi slot. */
const KEY = 'nestin.meetings.v1';
const load = (): MeetingSlot[] => {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return INITIAL;
};

export function useMeetings() {
  const [slots, setSlots] = useState<MeetingSlot[]>(load);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY) setSlots(load()); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const save = (fn: (s: MeetingSlot[]) => MeetingSlot[]) =>
    setSlots((cur) => {
      const next = fn(cur).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  const patch = (id: number, booking: Booking | undefined) => save((s) => s.map((x) => (x.id === id ? { ...x, booking } : x)));
  return {
    slots,
    addSlot: (sec: SectionId, date: string, time: string, mins: number) =>
      save((s) => [...s, { id: Date.now(), sec, date, time, mins }]),
    /** Crea tanti slot in un colpo (generazione automatica). */
    addSlots: (drafts: SlotDraft[]) => {
      const base = Date.now();
      save((s) => [...s, ...drafts.map((d, i) => ({ ...d, id: base + i }))]);
    },
    removeSlots: (ids: number[]) => save((s) => s.filter((x) => !ids.includes(x.id))),
    removeSlot: (id: number) => save((s) => s.filter((x) => x.id !== id)),
    /** Maestra: conferma o rifiuta una richiesta. */
    setStatus: (id: number, status: BookingStatus) =>
      save((s) => s.map((x) => (x.id === id && x.booking ? { ...x, booking: { ...x.booking, status } } : x))),
    /** Genitore: prenota (o sposta, liberando lo slot precedente). */
    book: (id: number, kidId: number, note?: string, fromId?: number) =>
      save((s) => s.map((x) =>
        x.id === id ? { ...x, booking: { kidId, status: 'attesa' as const, note } } : x.id === fromId ? { ...x, booking: undefined } : x)),
    cancel: (id: number) => patch(id, undefined)
  };
}

/**
 * Lo slot è della maestra? Sì se l'ha creato lei (teacherId); gli slot vecchi senza maestra
 * contano per le maestre delle classi di quella sezione.
 */
export function slotOfTeacher(s: MeetingSlot, teacherId: string, cls: ClassesState): boolean {
  if (s.teacherId) return s.teacherId === teacherId;
  return classesOfTeacher(cls, teacherId).some((c) => c.sec === s.sec);
}
