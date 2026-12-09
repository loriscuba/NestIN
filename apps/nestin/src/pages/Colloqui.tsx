import { useState } from 'react';
import {
  BOOKING_META, DEMO_TEACHERS, SECTIONS, groupName, fmtDate, kidsOfTeacher, loadMeTeacher, meetingsToday, saveMeTeacher, slotOfTeacher, useClasses, useCloud, useMeetings,
  type MeetingSlot
} from '@nestin/shared';
import { useStore } from '../store';
import { SlotWizard } from './SlotWizard';
import { BookedActions, ForceKidPicker, ForceSibling, ForcedBadge } from './MeetingActions';

export function Colloqui() {
  const { kids, role } = useStore();
  const cloud = useCloud();
  const cls = useClasses();
  const { slots, addSlots, removeSlot, removeSlots, setStatus, assign, release, reschedule, forceBook, error } = useMeetings();
  const TODAY = meetingsToday();
  /** Riga aperta per spostare o cancellare il colloquio. */
  const [editId, setEditId] = useState<number | null>(null);
  /** Amministratore: prenotazione forzata aperta su questa riga. */
  const [forceId, setForceId] = useState<number | null>(null);
  const admin = role === 'segreteria';
  const loggedTeacher = cloud.role === 'staff' && cloud.staffRole === 'teacher' ? cloud.userId : undefined;
  const [demoMe, setDemoMe] = useState(loadMeTeacher);
  /** Amministratore: '' = tutte le maestre */
  const [pick, setPick] = useState('');
  const meId = admin ? pick : loggedTeacher ?? demoMe;
  const me = cls.teachers.find((t) => t.id === meId) ?? (loggedTeacher ? { id: loggedTeacher, name: cloud.name || 'Io' } : undefined);

  const list = meId ? slots.filter((s) => slotOfTeacher(s, meId, cls)) : slots;
  const pending = list.filter((s) => s.booking?.status === 'attesa').length;
  const freeIds = list.filter((s) => !s.booking || s.booking.status === 'rifiutato').map((s) => s.id);
  const cols = 'minmax(0,2fr) minmax(0,2fr) minmax(0,2fr) minmax(0,2fr) minmax(0,3fr)';

  /** Spostare/cancellare: Amministratore tutti; Insegnante solo i colloqui dei suoi bambini. */
  const myKids = new Set(admin ? [] : kidsOfTeacher(cls, loggedTeacher ?? demoMe));
  const canManage = (s: MeetingSlot) => !!s.booking && s.booking.status !== 'rifiutato' && s.date >= TODAY
    && (admin || myKids.has(s.booking.kidId));

  const audience = (s: MeetingSlot) => {
    if (s.kidIds) return `${s.kidIds.length} bambini di ${s.teacherName ?? 'una maestra'}`;
    if (s.classId != null) return `${cls.structure === 'solo_sezioni' ? 'Sezione' : 'Classe'} ${cls.classes.find((c) => c.id === s.classId)?.name ?? '—'}`;
    return cls.structure === 'solo_classi' ? groupName(cls, s.sec, s.classId) : `Sezione ${SECTIONS[s.sec].name}`;
  };

  return (
    <section className="stack">
      {error && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{error}</div>}
      {cls.cloudError && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{cls.cloudError}</div>}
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

      {me ? (
        <SlotWizard key={me.id} teacherId={me.id} teacherName={me.name} cls={cls} kids={kids} existing={slots} onCreate={addSlots} />
      ) : (
        <div className="card sun">
          <strong>Scegli una maestra per creare i suoi slot</strong>
          <div className="muted">
            {cls.teachers.length ? 'Tocca il nome di una maestra qui sopra.' : 'Non ci sono ancora Insegnanti: creale in Utenti e assegnale in Classi.'}
          </div>
        </div>
      )}

      <div className="card">
        <div className="row between wrap">
          <h2>Slot creati{me ? ` · ${me.name}` : ''}</h2>
          <div className="row wrap" style={{ gap: 8 }}>
            {pending > 0 && <span className="badge warn">{pending} da confermare</span>}
            {freeIds.length > 1 && (
              <button className="btn ghost" onClick={() => { if (window.confirm(`Eliminare i ${freeIds.length} slot liberi mostrati?`)) removeSlots(freeIds); }}>
                Elimina i {freeIds.length} slot liberi
              </button>
            )}
          </div>
        </div>
        <div className="table-head" style={{ gridTemplateColumns: cols }}><span>Quando</span><span>Per chi</span><span>Famiglia</span><span>Stato</span><span /></div>
        {list.length === 0 && <div className="muted">Nessuno slot: creali qui sopra.</div>}
        {list.map((s) => {
          const b = s.booking;
          const kid = b && kids.find((k) => k.id === b.kidId);
          return (
            <div key={s.id}>
            <div className="table-row" style={{ gridTemplateColumns: cols }}>
              <span><b>{fmtDate(s.date)}</b> {s.time} · {s.mins}′{!meId && s.teacherName && <div className="small muted">{s.teacherName}</div>}</span>
              <span className="small">{audience(s)}</span>
              <span>{kid ? <><b>{kid.name}</b>{b?.note && <div className="small muted">{b.note}</div>}</> : <span className="muted">Libero</span>}</span>
              <span>{b ? <><span className={`badge ${BOOKING_META[b.status].cls}`}>{BOOKING_META[b.status].label}</span>{b.status !== 'rifiutato' && <> <ForcedBadge slot={s} /></>}</> : '—'}</span>
              <span className="row wrap" style={{ gap: 6 }}>
                {b?.status === 'attesa' && <>
                  <button className="btn ok" onClick={() => setStatus(s.id, 'confermato')}>Conferma</button>
                  <button className="btn warn" onClick={() => setStatus(s.id, 'rifiutato')}>Rifiuta</button>
                </>}
                {(!b || b.status === 'rifiutato') && <button className="btn ghost" onClick={() => removeSlot(s.id)}>Elimina</button>}
                {admin && s.date >= TODAY && forceId !== s.id && (
                  <button className="btn ghost" onClick={() => { setForceId(s.id); setEditId(null); }}
                    title="Senza controlli su maestra, classe e corsi: es. la mamma che vuole due colloqui per i suoi figli">
                    {!b || b.status === 'rifiutato' ? 'Prenota forzando' : 'Anche un fratello'}
                  </button>
                )}
                {canManage(s) && editId !== s.id && (
                  <button className="btn outline" onClick={() => { setEditId(s.id); setForceId(null); }}>Sposta o cancella</button>
                )}
              </span>
            </div>
            {forceId === s.id && admin && (
              <div className="ag-assign" style={{ padding: '10px 0 14px' }}>
                {!b || b.status === 'rifiutato' ? (
                  <ForceKidPicker
                    slot={s}
                    kids={kids}
                    where={(k) => groupName(cls, k.sec, undefined, k.id)}
                    onForce={(kidId, note) => forceBook(s.id, kidId, note)}
                    onClose={() => setForceId(null)}
                  />
                ) : (
                  <ForceSibling
                    slot={s}
                    kid={kid}
                    kids={kids}
                    slots={slots}
                    today={TODAY}
                    onForce={(id, kidId, note) => forceBook(id, kidId, note)}
                    onClose={() => setForceId(null)}
                  />
                )}
              </div>
            )}
            {editId === s.id && b && canManage(s) && (
              <div className="ag-assign" style={{ padding: '10px 0 14px' }}>
                <BookedActions
                  slot={s}
                  kidName={kid?.name ?? 'Bambino'}
                  today={TODAY}
                  targets={slots.filter((t) => t.id !== s.id && t.date >= TODAY && (!t.booking || t.booking.status === 'rifiutato')
                    && (t.teacherId ?? '') === (s.teacherId ?? ''))}
                  onMove={(to) => assign(to, b.kidId, s.id)}
                  onReschedule={(d, t) => reschedule(s.id, d, t)}
                  onRelease={(del) => release(s.id, del)}
                  onClose={() => setEditId(null)}
                />
              </div>
            )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
