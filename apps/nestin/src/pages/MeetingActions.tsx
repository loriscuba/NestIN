import { useMemo, useState } from 'react';
import { teacherColor, type Kid, type MeetingSlot } from '@nestin/shared';

const toDate = (iso: string) => new Date(iso + 'T00:00:00Z');
export const fmtShort = (s: Pick<MeetingSlot, 'date' | 'time'>) =>
  `${toDate(s.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} ${s.time}`;

/**
 * Colloquio prenotato o assegnato: la scuola lo sposta (nuovo giorno/orario, o un orario libero
 * della stessa maestra) o lo cancella (l'orario resta libero oppure si elimina).
 * Nessun limite di giorni: il preavviso di Impostazioni vale solo per i genitori in NestApp.
 * Usato in Colloqui ("Slot creati") e nel dettaglio dell'Agenda.
 */
export function BookedActions({ slot, kidName, targets, today, onMove, onReschedule, onRelease, onClose }: {
  slot: MeetingSlot;
  kidName: string;
  /** Orari liberi della stessa maestra dove spostarlo. */
  targets: MeetingSlot[];
  today: string;
  onMove: (toId: number) => void;
  onReschedule: (date: string, time: string) => void;
  onRelease: (alsoDelete: boolean) => void;
  onClose?: () => void;
}) {
  const [mode, setMode] = useState<'' | 'sposta' | 'cancella'>('');
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const back = () => { setMode(''); onClose?.(); };
  const same = date === slot.date && time === slot.time;
  const okNew = !!date && date >= today && /^\d{2}:\d{2}$/.test(time) && !same;

  return (
    <div className="stack" style={{ gap: 8 }}>
      {mode === '' && (
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn outline" onClick={() => setMode('sposta')}>Sposta</button>
          <button className="btn outline" onClick={() => setMode('cancella')}>Cancella</button>
          {onClose && <button className="btn ghost" onClick={onClose}>Chiudi</button>}
        </div>
      )}
      {mode === 'cancella' && (
        <div className="stack" style={{ gap: 8 }}>
          <div>Cancellare il colloquio di <b>{kidName}</b> di {fmtShort(slot)}? La famiglia riceve un avviso se ha NestApp.</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn warn" onClick={() => { onRelease(false); back(); }}>Cancella, l’orario resta libero</button>
            <button className="btn warn" onClick={() => { onRelease(true); back(); }}>Cancella ed elimina l’orario</button>
            <button className="btn ghost" onClick={back}>No</button>
          </div>
        </div>
      )}
      {mode === 'sposta' && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row between wrap" style={{ gap: 8 }}>
            <b>Sposta il colloquio di {kidName}</b>
            <button className="btn ghost small" onClick={back}>Annulla</button>
          </div>
          <div className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="label">Nuovo giorno</span>
              <input className="input" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 'auto' }} />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="label">Ora</span>
              <input className="input" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} style={{ width: 'auto' }} />
            </label>
            <button className="btn ok" disabled={!okNew} onClick={() => { onReschedule(date, time); back(); }}>Sposta qui</button>
          </div>
          {targets.length > 0 && (
            <>
              <div className="small muted">Oppure su un orario libero di questa maestra:</div>
              <div className="row wrap" style={{ gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {[...targets].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((t) => (
                  <button key={t.id} className="btn outline small" onClick={() => { onMove(t.id); back(); }}>{fmtShort(t)}</button>
                ))}
              </div>
            </>
          )}
          <div className="small muted">Il colloquio risulta confermato nel nuovo orario. Se la famiglia ha NestApp riceve un avviso.</div>
        </div>
      )}
    </div>
  );
}


const fmtWhen = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
const isFreeSlot = (s: MeetingSlot) => !s.booking || s.booking.status === 'rifiutato';
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Segno "Forzata" su un colloquio prenotato dall'Amministratore fuori dalle regole: chi e quando. */
export function ForcedBadge({ slot, long }: { slot: MeetingSlot; long?: boolean }) {
  const f = slot.booking?.forced;
  if (!f) return null;
  const who = `Prenotazione forzata da ${f.by} il ${fmtWhen(f.at)}`;
  return long
    ? <span className="badge warn" title={who} style={{ whiteSpace: 'normal' }}>{who}</span>
    : <span className="badge warn small" title={who}>Forzata</span>;
}

/**
 * Amministratore: prenota uno slot libero forzando (niente controlli su maestra, classe, corsi,
 * "un colloquio per maestra", preavviso). Si sceglie il bambino; i fratelli del bambino in `near`
 * stanno in cima. Confermato subito, la famiglia e la maestra ricevono un avviso.
 */
export function ForceKidPicker({ slot, kids, where, near, onForce, onClose }: {
  slot: MeetingSlot;
  kids: Kid[];
  where: (k: Kid) => string;
  /** Famiglia da mettere in cima (es. il fratello appena prenotato) */
  near?: number | null;
  onForce: (kidId: number, note?: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return kids
      .filter((k) => words.every((w) => norm(k.name).includes(w)))
      .sort((a, b) => Number(near != null && b.familyId === near) - Number(near != null && a.familyId === near) || a.name.localeCompare(b.name, 'it'));
  }, [q, kids, near]);
  return (
    <div className="stack ag-assign" style={{ gap: 8 }}>
      <div className="row between wrap" style={{ gap: 8 }}>
        <b>Prenota forzando {fmtShort(slot)}{slot.teacherName ? ` · ${slot.teacherName}` : ''}</b>
        <button className="btn ghost small" onClick={onClose}>Annulla</button>
      </div>
      <div className="small muted">Senza i controlli su maestra, classe e corsi e senza il limite di un colloquio per maestra: per esempio la mamma che vuole due colloqui per i suoi figli.</div>
      <input className="input" autoFocus placeholder="Cerca il bambino per nome…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca bambino" />
      <input className="input" placeholder="Nota (facoltativa), es. «Mamma di Luca e Sara, due colloqui di seguito»" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} aria-label="Nota" />
      <div className="stack" style={{ gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {list.slice(0, 30).map((k) => (
          <div key={k.id} className="row between wrap ag-assign-row" style={{ gap: 8 }}>
            <span><b>{k.name}</b> <span className="small muted">· {where(k)}</span>
              {near != null && k.familyId === near && <span className="badge navy-soft small" style={{ marginLeft: 6 }}>Stessa famiglia</span>}</span>
            <button className="btn warn small" onClick={() => { onForce(k.id, note.trim() || undefined); onClose(); }}>Prenota forzando</button>
          </div>
        ))}
        {list.length === 0 && <div className="muted">Nessun bambino con questo nome.</div>}
        {list.length > 30 && <div className="small muted">Altri {list.length - 30}: scrivi qualche lettera del nome.</div>}
      </div>
      <div className="small muted">Il colloquio risulta confermato e segnato «Forzata» con il tuo nome. La famiglia (se ha NestApp) e la maestra ricevono un avviso. Si sposta o cancella come gli altri.</div>
    </div>
  );
}

/**
 * Amministratore, da un colloquio prenotato: prenota anche un fratello/sorella (stessa famiglia)
 * su un altro orario libero, forzando. In cima gli orari dello stesso giorno più vicini a questo,
 * di qualsiasi maestra, così la mamma fa i colloqui uno dopo l'altro.
 */
export function ForceSibling({ slot, kid, kids, slots, today, onForce, onClose }: {
  slot: MeetingSlot;
  kid: Kid | undefined;
  kids: Kid[];
  slots: MeetingSlot[];
  today: string;
  onForce: (slotId: number, kidId: number, note?: string) => void;
  onClose: () => void;
}) {
  const siblings = kid?.familyId != null ? kids.filter((k) => k.id !== kid.id && k.familyId === kid.familyId) : [];
  const [sib, setSib] = useState<number | null>(siblings.length === 1 ? siblings[0].id : null);
  const [all, setAll] = useState(false);
  const end = toMin(slot.time) + slot.mins;
  const free = useMemo(() => slots
    .filter((s) => s.id !== slot.id && s.date >= today && isFreeSlot(s))
    .map((s) => ({ s, same: s.date === slot.date, dist: Math.abs(toMin(s.time) - end) }))
    .sort((a, b) => Number(b.same) - Number(a.same) || (a.same ? a.dist - b.dist : (a.s.date + a.s.time).localeCompare(b.s.date + b.s.time))),
  [slots, slot.id, slot.date, today, end]);
  const shown = all ? free : free.filter((x) => x.same);
  const sibKid = siblings.find((k) => k.id === sib);
  return (
    <div className="stack ag-assign" style={{ gap: 8 }}>
      <div className="row between wrap" style={{ gap: 8 }}>
        <b>Prenota anche un fratello o una sorella</b>
        <button className="btn ghost small" onClick={onClose}>Annulla</button>
      </div>
      {siblings.length === 0 ? (
        <div className="muted">{kid?.name ?? 'Questo bambino'} non ha fratelli collegati alla stessa famiglia in NestIN. Per un altro bambino apri uno slot libero e usa «Prenota forzando».</div>
      ) : (
        <>
          <div className="row wrap" style={{ gap: 6 }}>
            {siblings.map((k) => (
              <button key={k.id} className={`chip${sib === k.id ? ' on' : ''}`} onClick={() => setSib(k.id)}>{k.name}</button>
            ))}
          </div>
          {sibKid && (
            <>
              <div className="small muted">
                {all ? 'Tutti gli orari liberi da oggi, di qualsiasi maestra:' : `Orari liberi dello stesso giorno, i più vicini alle ${slot.time} in cima (qualsiasi maestra):`}
              </div>
              {shown.length === 0 && <div className="muted">{all ? 'Nessun orario libero: creane uno in Slot colloqui.' : 'Nessun orario libero quel giorno.'}</div>}
              <div className="stack" style={{ gap: 6, maxHeight: 300, overflowY: 'auto' }}>
                {shown.slice(0, 40).map(({ s }) => (
                  <div key={s.id} className="row between wrap ag-assign-row" style={{ gap: 8 }}>
                    <span><b>{fmtShort(s)}</b> <span className="small muted">· {s.mins}′{s.teacherName ? ` · ${s.teacherName}` : ''}</span></span>
                    <button className="btn warn small" onClick={() => { onForce(s.id, sibKid.id, `Fratello/sorella di ${kid!.name}`); onClose(); }}>Prenota forzando</button>
                  </div>
                ))}
              </div>
              <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>
                {all ? 'Solo lo stesso giorno' : 'Mostra anche gli altri giorni'}
              </button>
              <div className="small muted">Senza controlli su maestra, classe e corsi. Confermato e segnato «Forzata»; la famiglia e la maestra ricevono un avviso.</div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Amministratore: "Tutte le maestre" + una linguetta per maestra, con il suo colore
 * (lo stesso degli slot nell'Agenda) e quanti colloqui ha prenotati su quanti slot.
 */
export function TeacherChips({ teachers, slots, pick, setPick, today }: {
  teachers: { id: string; name: string }[];
  slots: MeetingSlot[];
  pick: string;
  setPick: (id: string) => void;
  today: string;
}) {
  const future = slots.filter((s) => s.date >= today);
  const booked = (l: MeetingSlot[]) => l.filter((s) => s.booking && s.booking.status !== 'rifiutato').length;
  return (
    <div className="row wrap" style={{ gap: 8 }} role="group" aria-label="Maestra">
      <button className={`chip${pick === '' ? ' on' : ''}`} onClick={() => setPick('')}>Tutte le maestre</button>
      {teachers.map((t) => {
        const mine = future.filter((s) => s.teacherId === t.id);
        return (
          <button key={t.id} className={`chip teacher-chip${pick === t.id ? ' on' : ''}`} onClick={() => setPick(t.id)}
            title={`${booked(mine)} prenotati su ${mine.length} slot futuri`}>
            <span className="t-dot" style={{ background: teacherColor(t.id, { teachers }) }} aria-hidden />
            {t.name}
            {mine.length > 0 && <span className="small muted"> {booked(mine)}/{mine.length}</span>}
          </button>
        );
      })}
    </div>
  );
}
