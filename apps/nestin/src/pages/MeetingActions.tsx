import { useState } from 'react';
import type { MeetingSlot } from '@nestin/shared';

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
