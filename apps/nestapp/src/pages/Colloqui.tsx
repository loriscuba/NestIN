import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BOOKING_META, canBook, canChange, fmtDate, isFree, meetingsToday, slotVisibleTo, useAutoConfirm, useClasses, useCloud, useChangeDays, useMeetings, usePref } from '@nestin/shared';
import { InstallCard } from '../InstallGuide';
import { useStore } from '../store';
import { notifyWanted, openNotifyPrompt } from '../NotifyPrompt';

/**
 * Prenotazione del colloquio con la maestra: il genitore vede gli orari liberi della maestra
 * del proprio figlio (slot per il bambino, per la sua classe o per la sezione), ne prenota uno
 * e aspetta la conferma. Con l'accesso i dati sono su Supabase e la prenotazione passa dal server.
 */
export function Colloqui() {
  const { child } = useStore();
  const cloud = useCloud();
  const { slots, book, cancel, error } = useMeetings();
  const cls = useClasses();
  const [changeDays] = useChangeDays();
  const [autoConfirm] = useAutoConfirm();
  const [installLater, setInstallLater] = usePref<number>('installaPiuTardi', 0);
  const [moving, setMoving] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const today = meetingsToday();
  const logged = cloud.role === 'family';
  const mine = slots.find((s) => s.booking?.kidId === child.id && s.booking.status !== 'rifiutato' && s.date >= today);
  const refused = slots.filter((s) => s.booking?.kidId === child.id && s.booking.status === 'rifiutato' && s.date >= today);
  const free = slots.filter((s) => slotVisibleTo(s, child, cls) && isFree(s) && canBook(s) && s.date > today);
  const showFree = !mine || moving !== null;
  const teachers = [...new Set(free.map((s) => s.teacherName).filter(Boolean))];

  const pick = (id: number) => {
    book(id, child.id, note.trim() || undefined, moving ?? undefined);
    setMoving(null);
    setNote('');
    if (logged && notifyWanted()) setTimeout(openNotifyPrompt, 600);
  };

  return (
    <>
      <h2 style={{ fontSize: 22 }}>Colloqui con la maestra</h2>
      <div className="small muted">
        {teachers.length === 1 ? `Orari di ${teachers[0]}. ` : ''}
        Prenotate un orario{autoConfirm ? ': la prenotazione è confermata subito.' : ': la maestra conferma la richiesta.'} Potete modificare o annullare fino a {changeDays} {changeDays === 1 ? 'giorno' : 'giorni'} prima.{' '}
        <Link to="/guida" style={{ color: 'var(--navy)', fontWeight: 700 }}>Come funziona?</Link>
      </div>
      {error && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal' }}>{error}</div>}
      {logged && notifyWanted() && (
        <button className="pcard" style={{ textAlign: 'left', flexDirection: 'row', alignItems: 'center', gap: 12, background: 'var(--warn-bg)', border: 0 }} onClick={openNotifyPrompt}>
          <span style={{ fontSize: 24 }} aria-hidden>🔔</span>
          <span><b>Attivate il promemoria</b><br /><span className="small">Vi avvisiamo 2 giorni prima del colloquio.</span></span>
        </button>
      )}
      {Date.now() - installLater > 7 * 86400000 && <InstallCard onLater={() => setInstallLater(Date.now())} />}
      {refused.map((s) => (
        <div key={s.id} className="pcard" style={{ background: 'var(--bad-bg)', color: 'var(--bad-fg)', border: 0 }}>
          {s.teacherName ?? 'La maestra'} non può il {fmtDate(s.date)} alle {s.time}: scegliete un altro orario.
        </div>
      ))}
      {mine && (
        <div className="pcard" style={{ padding: 18, gap: 10 }}>
          <div className="label">La vostra prenotazione</div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{fmtDate(mine.date)} · {mine.time} ({mine.mins} min)</div>
          {mine.teacherName && <div className="small muted">Con {mine.teacherName}</div>}
          <span className={`badge ${BOOKING_META[mine.booking!.status].cls}`} style={{ alignSelf: 'start' }}>{BOOKING_META[mine.booking!.status].label}</span>
          {mine.booking!.status === 'attesa' && <div className="small muted">Vi avvisiamo appena la maestra conferma.</div>}
          {canChange(mine, changeDays) ? (
            <div className="row" style={{ gap: 8 }}>
              <button className="pbtn outline" onClick={() => setMoving(moving ? null : mine.id)}>{moving ? 'Lascia così' : 'Modifica'}</button>
              <button className="pbtn outline" onClick={() => { cancel(mine.id); setMoving(null); }}>Annulla</button>
            </div>
          ) : (
            <div className="small muted">Mancano meno di {changeDays} {changeDays === 1 ? 'giorno' : 'giorni'}: per cambiare o annullare contattate la scuola.</div>
          )}
        </div>
      )}
      {showFree && (
        <div className="pcard" style={{ padding: 18, gap: 10 }}>
          <div className="label">{moving ? 'Scegliete il nuovo orario' : 'Orari disponibili'}</div>
          {free.length === 0 && <div className="muted">Nessun orario libero al momento. Quando la maestra ne apre di nuovi, li trovate qui.</div>}
          {free.length > 0 && <input className="input" placeholder="Argomento (facoltativo)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
          {free.map((s) => (
            <button key={s.id} className="pbtn outline" onClick={() => pick(s.id)}>
              {fmtDate(s.date)} · {s.time} ({s.mins} min){s.teacherName && teachers.length > 1 ? ` · ${s.teacherName}` : ''}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
