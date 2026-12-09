import { useMemo, useState } from 'react';
import {
  BOOKING_META, DEMO_TEACHERS, meetingsToday, SECTIONS, SECTION_IDS, groupName, showSections, loadMeTeacher, saveMeTeacher, slotOfTeacher,
  kidsOfTeacher, slotVisibleTo, useAutoConfirm, useClasses, useCloud, useMeetings,
  type BookingStatus, type Kid, type MeetingSlot, type SectionId
} from '@nestin/shared';
import { useStore } from '../store';
import { BookedActions, ForceKidPicker, ForceSibling, ForcedBadge, fmtShort } from './MeetingActions';

/**
 * Colloqui (prima "Agenda") per le insegnanti: vista settimana o mese delle prenotazioni
 * che i genitori fanno da NestApp. Legge gli stessi slot della pagina Colloqui
 * (useMeetings), quindi una prenotazione nuova compare subito anche qui.
 * L'Insegnante vede solo i suoi colloqui (slotOfTeacher: slot creati da lei o delle sue
 * classi), l'Amministratore tutti, con un filtro per maestra.
 *
 * Assegnazione manuale (es. nonni o genitori senza app che telefonano): su uno slot libero
 * "Assegna" sceglie il bambino (Insegnante: solo i suoi; Amministratore: tutti), confermato subito;
 * su uno prenotato "Sposta" (nuovo giorno/orario o un orario libero) e "Cancella". Passa da
 * assign_meeting / reschedule_meeting / release_meeting sul server,
 * che controllano i permessi e avvisano la famiglia se ha NestApp.
 */

type View = 'settimana' | 'mese';
type Filter = 'prenotati' | 'attesa' | 'liberi' | 'tutti';

const DAY_MS = 86400000;
const toDate = (iso: string) => new Date(iso + 'T00:00:00Z');
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => toIso(new Date(toDate(iso).getTime() + n * DAY_MS));
/** Lunedì della settimana che contiene il giorno. */
const monday = (iso: string) => addDays(iso, -((toDate(iso).getUTCDay() + 6) % 7));
const firstOfMonth = (iso: string) => iso.slice(0, 8) + '01';
const addMonths = (iso: string, n: number) => {
  const d = toDate(firstOfMonth(iso));
  d.setUTCMonth(d.getUTCMonth() + n);
  return toIso(d);
};
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => toDate(iso).toLocaleDateString('it-IT', { ...o, timeZone: 'UTC' });
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const endTime = (s: MeetingSlot) => {
  const [h, m] = s.time.split(':').map(Number);
  const t = h * 60 + m + s.mins;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const statusOf = (s: MeetingSlot): BookingStatus | 'libero' =>
  !s.booking || s.booking.status === 'rifiutato' ? (s.booking ? 'rifiutato' : 'libero') : s.booking.status;

export function Agenda() {
  /** Con i dati su Supabase la data vera, nella demo la data di esempio. */
  const TODAY = meetingsToday();
  const { kids, role } = useStore();
  const { slots, setStatus, assign, release, reschedule, forceBook, error } = useMeetings();
  const [autoConfirm] = useAutoConfirm();
  const cloud = useCloud();
  const cls = useClasses();
  const admin = role === 'segreteria';
  const loggedTeacher = cloud.role === 'staff' && cloud.staffRole === 'teacher' ? cloud.userId : undefined;
  const [demoMe, setDemoMe] = useState(loadMeTeacher);
  /** Amministratore: '' = tutte le maestre */
  const [pick, setPick] = useState('');
  const meId = admin ? pick : loggedTeacher ?? demoMe;
  const mine = useMemo(() => (meId ? slots.filter((s) => slotOfTeacher(s, meId, cls)) : slots), [slots, meId, cls]);
  const allowedSecs = SECTION_IDS.filter((id) => mine.some((s) => s.sec === id));

  const [view, setView] = useState<View>('settimana');
  const [anchor, setAnchor] = useState(TODAY);
  const [sec, setSec] = useState<SectionId | 'all'>('all');
  const [filter, setFilter] = useState<Filter>('prenotati');
  const [openId, setOpenId] = useState<number | null>(null);
  /** Amministratore: pannello di prenotazione forzata aperto su questo slot. */
  const [forceOn, setForceOn] = useState<number | null>(null);

  const curSec = sec !== 'all' && allowedSecs.includes(sec) ? sec : 'all';
  const secs = curSec === 'all' ? allowedSecs : [curSec];
  const visible = useMemo(() => mine.filter((s) => {
    if (!secs.includes(s.sec)) return false;
    const st = statusOf(s);
    if (filter === 'attesa') return st === 'attesa';
    if (filter === 'liberi') return st === 'libero' || st === 'rifiutato';
    if (filter === 'prenotati') return st === 'attesa' || st === 'confermato';
    return true;
  }), [mine, secs, filter]);

  // Intervallo mostrato
  const start = view === 'settimana' ? monday(anchor) : monday(firstOfMonth(anchor));
  const monthEnd = addDays(addMonths(anchor, 1), -1);
  const days = view === 'settimana'
    ? Array.from({ length: 7 }, (_, i) => addDays(start, i))
    : Array.from({ length: Math.ceil((toDate(monthEnd).getTime() - toDate(start).getTime()) / DAY_MS / 7 + 1 / 7) * 7 }, (_, i) => addDays(start, i));
  const rangeFrom = view === 'settimana' ? start : firstOfMonth(anchor);
  const rangeTo = view === 'settimana' ? addDays(start, 6) : monthEnd;
  const byDay = useMemo(() => {
    const m = new Map<string, MeetingSlot[]>();
    for (const s of visible) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    for (const l of m.values()) l.sort((a, b) => a.time.localeCompare(b.time));
    return m;
  }, [visible]);
  // Nella settimana nascondo sabato e domenica se vuoti.
  const shownDays = view === 'settimana' ? days.filter((d, i) => i < 5 || byDay.has(d)) : days;

  const inRange = visible.filter((s) => s.date >= rangeFrom && s.date <= rangeTo);
  const scope = mine.filter((s) => secs.includes(s.sec) && s.date >= rangeFrom && s.date <= rangeTo);
  const count = (st: BookingStatus | 'libero') => scope.filter((s) => statusOf(s) === st).length;
  const pendingAll = mine.filter((s) => secs.includes(s.sec) && s.booking?.status === 'attesa' && s.date >= TODAY)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const label = view === 'settimana'
    ? `${fmt(rangeFrom, { day: 'numeric', month: 'short' })} – ${fmt(rangeTo, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : fmt(rangeFrom, { month: 'long', year: 'numeric' });
  const move = (n: number) => setAnchor(view === 'settimana' ? addDays(anchor, 7 * n) : addMonths(anchor, n));
  const open = slots.find((s) => s.id === openId);
  const kidName = (s: MeetingSlot) => kids.find((k) => k.id === s.booking?.kidId)?.name ?? 'Bambino';
  /** Bambini a cui si può assegnare un colloquio: Amministratore tutti, Insegnante i suoi. */
  const assignable = useMemo(() => {
    if (admin) return kids;
    const tid = loggedTeacher ?? demoMe;
    const ids = new Set(kidsOfTeacher(cls, tid));
    return kids.filter((k) => ids.has(k.id));
  }, [admin, kids, cls, loggedTeacher, demoMe]);
  /** Spostare/cancellare: Amministratore tutto, Insegnante solo i colloqui dei suoi bambini. */
  const canManage = (s: MeetingSlot) => admin || (!!s.booking && assignable.some((k) => k.id === s.booking!.kidId));
  const slotVisibleOrAdmin = (s: MeetingSlot, kidId: number) => {
    const k = kids.find((x) => x.id === kidId);
    return admin || !k || slotVisibleTo(s, k, cls);
  };

  const Event = ({ s, compact }: { s: MeetingSlot; compact?: boolean }) => {
    const st = statusOf(s);
    return (
      <button
        className={`ag-ev ${st}${openId === s.id ? ' sel' : ''}`}
        style={{ borderLeftColor: `var(--${s.sec})` }}
        onClick={() => setOpenId(openId === s.id ? null : s.id)}
        title={`${s.time} · ${groupName(cls, s.sec, s.classId)}`}
      >
        <b>{s.time}</b>{' '}
        {st === 'libero' || st === 'rifiutato' ? <span className="muted">Libero</span> : <span>{kidName(s)}</span>}
        {!compact && <span className="ag-ev-sub">{admin && !meId && s.teacherName ? `${s.teacherName} · ` : ''}{groupName(cls, s.sec, s.classId)} · {s.mins}′{st === 'attesa' ? ' · da confermare' : ''}{s.booking?.forced && st !== 'rifiutato' ? ' · forzata' : ''}</span>}
      </button>
    );
  };

  return (
    <section className="stack">
      {admin ? (
        <div className="row wrap" style={{ gap: 8 }}>
          <button className={`chip${pick === '' ? ' on' : ''}`} onClick={() => setPick('')}>Tutte le maestre</button>
          {cls.teachers.map((t) => (
            <button key={t.id} className={`chip${pick === t.id ? ' on' : ''}`} onClick={() => setPick(t.id)}>{t.name}</button>
          ))}
        </div>
      ) : !loggedTeacher && (
        <label className="row" style={{ gap: 8 }}>
          <span className="label">Demo: stai usando NestIN come</span>
          <select className="input" style={{ width: 'auto' }} value={demoMe} onChange={(e) => { setDemoMe(e.target.value); saveMeTeacher(e.target.value); }}>
            {DEMO_TEACHERS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      {error && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal' }}>{error}</div>}
      <div className="card ag-toolbar">
        <div className="row wrap between" style={{ gap: 12 }}>
          <div className="row wrap" style={{ gap: 8 }} role="group" aria-label="Vista">
            <button className={`chip${view === 'settimana' ? ' on' : ''}`} onClick={() => setView('settimana')}>Settimana</button>
            <button className={`chip${view === 'mese' ? ' on' : ''}`} onClick={() => setView('mese')}>Mese</button>
          </div>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <button className="btn outline ag-nav" aria-label="Periodo precedente" onClick={() => move(-1)}>‹</button>
            <button className="btn outline" onClick={() => setAnchor(TODAY)}>Oggi</button>
            <button className="btn outline ag-nav" aria-label="Periodo successivo" onClick={() => move(1)}>›</button>
            <h2 className="ag-label">{label}</h2>
          </div>
        </div>
        <div className="row wrap ag-filters" style={{ gap: 12, alignItems: 'end' }}>
          {showSections(cls.structure) && <label className="label ag-field">Sezione
            <select className="input" value={curSec === 'all' && allowedSecs.length === 1 ? allowedSecs[0] : curSec} onChange={(e) => setSec(e.target.value as SectionId | 'all')}>
              {allowedSecs.length !== 1 && <option value="all">{admin && !meId ? 'Tutte le sezioni' : 'Tutte le mie sezioni'}</option>}
              {allowedSecs.map((id) => <option key={id} value={id}>{SECTIONS[id].name}</option>)}
            </select>
          </label>}
          <label className="label ag-field">Mostra
            <select className="input" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="prenotati">Prenotazioni</option>
              <option value="attesa">Solo da confermare</option>
              <option value="liberi">Solo slot liberi</option>
              <option value="tutti">Anche gli slot liberi</option>
            </select>
          </label>
          <div className="row wrap ag-counts" style={{ gap: 6 }}>
            <span className="badge ok">{count('confermato')} {count('confermato') === 1 ? 'confermato' : 'confermati'}</span>
            {(!autoConfirm || count('attesa') > 0) && <span className="badge warn">{count('attesa')} da confermare</span>}
            <span className="badge navy-soft">{count('libero') + count('rifiutato')} {count('libero') + count('rifiutato') === 1 ? 'libero' : 'liberi'}</span>
          </div>
        </div>
      </div>

      {view === 'settimana' ? (
        <div className="ag-week" style={{ gridTemplateColumns: `repeat(${shownDays.length}, minmax(0, 1fr))` }}>
          {shownDays.map((d) => {
            const list = byDay.get(d) ?? [];
            return (
              <div key={d} className={`ag-day${d === TODAY ? ' today' : ''}`}>
                <div className="ag-day-h">
                  <span className="small muted">{fmt(d, { weekday: 'short' })}</span>
                  <b>{fmt(d, { day: 'numeric', month: 'short' })}</b>
                </div>
                {list.length === 0 ? <div className="small muted ag-empty">—</div> : list.map((s) => <Event key={s.id} s={s} />)}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ag-month">
          {WEEKDAYS.map((w) => <div key={w} className="ag-wd small muted">{w}</div>)}
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const out = d.slice(0, 7) !== rangeFrom.slice(0, 7);
            return (
              <div key={d} className={`ag-cell${out ? ' out' : ''}${d === TODAY ? ' today' : ''}`}>
                <button className="ag-num" onClick={() => { setAnchor(d); setView('settimana'); }} title="Apri la settimana">
                  {toDate(d).getUTCDate()}
                </button>
                {list.slice(0, 3).map((s) => <Event key={s.id} s={s} compact />)}
                {list.length > 3 && (
                  <button className="btn ghost small" onClick={() => { setAnchor(d); setView('settimana'); }}>+{list.length - 3} altri</button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {inRange.length === 0 && (
        <div className="muted">{filter === 'liberi' ? 'Nessuno slot libero in questo periodo.' : `Nessun colloquio ${filter === 'attesa' ? 'da confermare ' : ''}in questo periodo.`}</div>
      )}

      {open && (
        <div className="card ag-detail" role="region" aria-label="Dettaglio colloquio">
          <div className="row between wrap">
            <h2>{fmt(open.date, { weekday: 'long', day: 'numeric', month: 'long' })} · {open.time}–{endTime(open)}</h2>
            <button className="btn ghost" onClick={() => setOpenId(null)} aria-label="Chiudi">Chiudi</button>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <span className={`badge ${open.sec}`}>{groupName(cls, open.sec, open.classId)}</span>
            {open.teacherName && <span className="badge navy-soft">{open.teacherName}</span>}
            {open.booking
              ? <span className={`badge ${BOOKING_META[open.booking.status].cls}`}>{BOOKING_META[open.booking.status].label}</span>
              : <span className="badge navy-soft">Libero</span>}
            {open.booking && open.booking.status !== 'rifiutato' && <ForcedBadge slot={open} long />}
          </div>
          {open.booking && open.booking.status !== 'rifiutato' ? (
            <>
              <div><span className="label">Famiglia di</span> <b>{kidName(open)}</b></div>
              {open.booking.note && <div><span className="label">Nota del genitore</span><div>{open.booking.note}</div></div>}
              {open.booking.status === 'attesa' && (
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn ok" onClick={() => setStatus(open.id, 'confermato')}>Conferma</button>
                  <button className="btn warn" onClick={() => setStatus(open.id, 'rifiutato')}>Rifiuta</button>
                </div>
              )}
              {open.date >= TODAY && !canManage(open) && (
                <div className="small muted">Solo l’Amministratore o la maestra del bambino possono spostarlo o cancellarlo.</div>
              )}
              {open.date >= TODAY && canManage(open) && (
                <BookedActions
                  key={open.id}
                  slot={open}
                  kidName={kidName(open)}
                  today={TODAY}
                  targets={mine.filter((s) => s.id !== open.id && s.date >= TODAY && statusOf(s) !== 'attesa' && statusOf(s) !== 'confermato'
                    && (s.teacherId ?? '') === (open.teacherId ?? '') && slotVisibleOrAdmin(s, open.booking!.kidId))}
                  onMove={(to) => { assign(to, open.booking!.kidId, open.id); setOpenId(to); }}
                  onReschedule={(d, t) => { reschedule(open.id, d, t); setAnchor(d); }}
                  onRelease={(del) => { release(open.id, del); if (del) setOpenId(null); }}
                />
              )}
              {admin && open.date >= TODAY && (forceOn === open.id ? (
                <ForceSibling
                  key={`f${open.id}`}
                  slot={open}
                  kid={kids.find((k) => k.id === open.booking!.kidId)}
                  kids={kids}
                  slots={slots}
                  today={TODAY}
                  onForce={(id, kidId, note) => forceBook(id, kidId, note)}
                  onClose={() => setForceOn(null)}
                />
              ) : (
                <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setForceOn(open.id)}>
                  Prenota anche un fratello o una sorella…
                </button>
              ))}
            </>
          ) : open.date < TODAY ? (
            <div className="muted">Orario passato, nessuna prenotazione.</div>
          ) : (
            <>
              <div className="muted">Nessuna prenotazione: le famiglie possono ancora sceglierlo da NestApp, oppure assegnalo tu (es. a chi ha telefonato).</div>
              <AssignPicker
                key={open.id}
                slot={open}
                kids={assignable}
                eligible={(k) => slotVisibleTo(open, k, cls)}
                current={(k) => slots.find((s) => s.id !== open.id && s.booking?.kidId === k.id && s.booking.status !== 'rifiutato'
                  && s.date >= TODAY && (s.teacherId ?? '') === (open.teacherId ?? ''))}
                where={(k) => groupName(cls, k.sec, undefined, k.id)}
                onAssign={(kidId, fromId) => assign(open.id, kidId, fromId)}
              />
              {admin && (forceOn === open.id ? (
                <ForceKidPicker
                  key={`f${open.id}`}
                  slot={open}
                  kids={kids}
                  where={(k) => groupName(cls, k.sec, undefined, k.id)}
                  onForce={(kidId, note) => forceBook(open.id, kidId, note)}
                  onClose={() => setForceOn(null)}
                />
              ) : (
                <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setForceOn(open.id)}
                  title="Senza controlli su maestra, classe e corsi: es. la mamma che vuole due colloqui per i suoi figli">
                  Prenota forzando…
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {(!autoConfirm || pendingAll.length > 0) && <div className="card">
        <div className="row between wrap">
          <h2>Da confermare</h2>
          <span className="badge warn">{pendingAll.length}</span>
        </div>
        {pendingAll.length === 0 && <div className="muted">Nessuna richiesta in attesa.</div>}
        {pendingAll.map((s) => (
          <div key={s.id} className="table-row" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,2fr) minmax(0,1fr) minmax(0,2fr)' }}>
            <span><b>{fmt(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b> {s.time}</span>
            <span><b>{kidName(s)}</b>{s.booking?.note && <div className="small muted">{s.booking.note}</div>}</span>
            <span><span className={`badge ${s.sec}`}>{groupName(cls, s.sec, s.classId)}</span></span>
            <span className="row wrap" style={{ gap: 6 }}>
              <button className="btn ok" onClick={() => setStatus(s.id, 'confermato')}>Conferma</button>
              <button className="btn warn" onClick={() => setStatus(s.id, 'rifiutato')}>Rifiuta</button>
            </span>
          </div>
        ))}
      </div>}
    </section>
  );
}


/** Slot libero: cerca il bambino e assegnalo (o sposta qui il suo colloquio, se ne ha già uno con la stessa maestra). */
function AssignPicker({ slot, kids, eligible, current, where, onAssign }: {
  slot: MeetingSlot;
  kids: Kid[];
  eligible: (k: Kid) => boolean;
  current: (k: Kid) => MeetingSlot | undefined;
  where: (k: Kid) => string;
  onAssign: (kidId: number, fromId?: number) => void;
}) {
  const [q, setQ] = useState('');
  const [openPicker, setOpenPicker] = useState(false);
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return kids
      .filter((k) => words.every((w) => norm(k.name).includes(w)))
      .map((k) => ({ k, ok: eligible(k), cur: current(k) }))
      .sort((a, b) => Number(b.ok) - Number(a.ok) || Number(!!a.cur) - Number(!!b.cur) || a.k.name.localeCompare(b.k.name, 'it'));
  }, [q, kids, eligible, current]);
  if (!openPicker) {
    return (
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn" onClick={() => setOpenPicker(true)}>Assegna a un bambino</button>
      </div>
    );
  }
  return (
    <div className="stack ag-assign" style={{ gap: 8 }}>
      <div className="row between wrap" style={{ gap: 8 }}>
        <b>Assegna {fmtShort(slot)}</b>
        <button className="btn ghost small" onClick={() => setOpenPicker(false)}>Annulla</button>
      </div>
      <input className="input" autoFocus placeholder="Cerca il bambino per nome…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca bambino" />
      {kids.length === 0 && <div className="muted">Non hai bambini associati: chiedi all’Amministratore di collegarti alle tue classi.</div>}
      {kids.length > 0 && list.length === 0 && <div className="muted">Nessun bambino con questo nome.</div>}
      <div className="stack" style={{ gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {list.slice(0, 30).map(({ k, ok, cur }) => (
          <div key={k.id} className="row between wrap ag-assign-row" style={{ gap: 8 }}>
            <span>
              <b>{k.name}</b> <span className="small muted">· {where(k)}</span>
              {!ok && <div className="small muted">Di solito non vede questo orario in NestApp</div>}
              {cur && <div className="small muted">Ha già un colloquio {fmtShort(cur)}</div>}
            </span>
            {cur
              ? <button className="btn outline small" onClick={() => onAssign(k.id, cur.id)}>Sposta qui</button>
              : <button className="btn ok small" onClick={() => onAssign(k.id)}>Assegna</button>}
          </div>
        ))}
        {list.length > 30 && <div className="small muted">Altri {list.length - 30}: scrivi qualche lettera del nome.</div>}
      </div>
      <div className="small muted">Il colloquio risulta subito confermato. Se la famiglia ha NestApp riceve un avviso.</div>
    </div>
  );
}
