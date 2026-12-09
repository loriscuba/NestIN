import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SECTIONS, WEEKDAY_LONG, classSchedule, classShortName, type SchoolClass } from '@nestin/shared';
import { Modal } from '../Modal';
import { useStore } from '../store';
import { todayRome } from '../opsSync';
import { addDays, isoWeekday, longDate, markAttendance, useAttendanceRange, type AttState } from '../attendance';

/**
 * Appello di una classe in un giorno: elenco dei bambini con Presente / Assente.
 * Si apre dall'Agenda settimanale (clic sulla classe) e da Presenze → Per classe.
 * La presenza si salva per data + bambino + classe (tabella attendance).
 */
export function ClassPresenze({ c, day: initialDay, canEdit, onClose }: {
  c: SchoolClass | null;
  day: string;
  /** false = solo lettura (es. permesso Presenze spento) */
  canEdit: boolean;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const { kids } = useStore();
  const today = todayRome();
  const [day, setDay] = useState(initialDay);
  useEffect(() => setDay(initialDay), [initialDay, c?.id]);
  const { rows, loading, error, live } = useAttendanceRange(day, day, !!c);
  const [over, setOver] = useState<Record<number, AttState>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Cambiando giorno o quando arrivano i dati veri, contano quelli del database.
  useEffect(() => setOver({}), [rows, day]);
  useEffect(() => setErr(null), [day, c?.id]);

  const list = useMemo(() => {
    if (!c) return [];
    const byId = new Map(kids.map((k) => [k.id, k]));
    return c.kidIds.map((id) => byId.get(id)).filter((k): k is NonNullable<typeof k> => !!k)
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [c, kids]);

  const rowOf = useMemo(() => new Map(rows.map((r) => [r.kidId, r])), [rows]);
  const stateOf = (id: number): AttState => {
    if (over[id]) return over[id];
    const r = rowOf.get(id);
    return r ? (r.present ? 'present' : 'absent') : 'none';
  };

  if (!c) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;

  const sched = classSchedule(c);
  const secName = c.sec ? SECTIONS[c.sec]?.name : undefined;
  const otherDay = sched && isoWeekday(day) !== sched.day;
  const future = day > today;
  const editable = canEdit && !future;

  const counts = { present: 0, absent: 0, none: 0 };
  for (const k of list) counts[stateOf(k.id)]++;

  const mark = async (ids: number[], present: boolean) => {
    if (!editable || !ids.length) return;
    setOver((o) => ({ ...o, ...Object.fromEntries(ids.map((id) => [id, present ? 'present' : 'absent'])) }));
    setBusy(true);
    const e = await markAttendance(live, day, ids, present, () => c.id);
    setBusy(false);
    setErr(e);
    if (e) setOver({});
  };

  return (
    <Modal open={!!c} onClose={onClose} labelledBy="class-att-title" title={
      <div>
        <h2 id="class-att-title" style={{ margin: 0 }}>{classShortName(c, secName)}</h2>
        <div className="muted small">
          {[secName, sched ? `${WEEKDAY_LONG[sched.day - 1]} ${sched.start}–${sched.end}` : '', `${list.length} ${list.length === 1 ? 'bambino' : 'bambini'}`].filter(Boolean).join(' · ')}
        </div>
      </div>
    }>
      <div className="att-day">
        <button className="btn outline sm" onClick={() => setDay(addDays(day, sched ? -7 : -1))} aria-label="Lezione precedente">‹</button>
        <label className="att-date">
          <span className="small muted">Giorno</span>
          <input className="input" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <button className="btn outline sm" disabled={addDays(day, sched ? 7 : 1) > today} onClick={() => setDay(addDays(day, sched ? 7 : 1))} aria-label="Lezione successiva">›</button>
      </div>
      <div className="muted small" style={{ marginTop: -6 }}>
        {longDate(day)}{day === today ? ' · oggi' : ''}
        {otherDay && sched && <> · <b style={{ color: 'var(--warn-fg)' }}>la classe è di {WEEKDAY_LONG[sched.day - 1].toLowerCase()}</b></>}
      </div>

      <div className="row wrap between" style={{ gap: 8 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="badge ok">{counts.present} presenti</span>
          <span className="badge warn">{counts.absent} assenti</span>
          {counts.none > 0 && <span className="badge navy-soft">{counts.none} da segnare</span>}
        </div>
        {editable && list.length > 0 && (
          <button className="btn outline sm" disabled={busy || counts.present === list.length}
            onClick={() => void mark(list.filter((k) => stateOf(k.id) !== 'present').map((k) => k.id), true)}>
            Segna tutti presenti
          </button>
        )}
      </div>

      {err && <div className="card sun small" role="alert">{err}</div>}
      {error && <div className="card sun small" role="alert">{error}</div>}
      {!canEdit && <div className="muted small">Solo lettura: per segnare le presenze serve il permesso Presenze.</div>}
      {future && canEdit && <div className="muted small">Le presenze si segnano solo per oggi o per i giorni passati.</div>}
      {loading && rows.length === 0 && <div className="muted small">Carico le presenze…</div>}
      {list.length === 0 && <div className="muted">Nessun bambino in questa classe.</div>}

      <div className="att-list">
        {list.map((k) => {
          const st = stateOf(k.id);
          const ing = rowOf.get(k.id)?.ingresso;
          return (
            <div key={k.id} className={`att-row ${st}`}>
              <div className="att-name">
                <b>{k.name}</b>
                {st === 'present' && ing && ing !== '—' && <span className="muted small">ingresso {ing}</span>}
              </div>
              <div className="att-btns" role="group" aria-label={`Presenza di ${k.name}`}>
                <button className={`att-btn p${st === 'present' ? ' on' : ''}`} aria-pressed={st === 'present'}
                  disabled={!editable || busy} onClick={() => void mark([k.id], true)}>Presente</button>
                <button className={`att-btn a${st === 'absent' ? ' on' : ''}`} aria-pressed={st === 'absent'}
                  disabled={!editable || busy} onClick={() => void mark([k.id], false)}>Assente</button>
              </div>
            </div>
          );
        })}
      </div>

      <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }}
        onClick={() => { onClose(); nav('/presenze', { state: { tab: 'report', classId: c.id } }); }}>
        Report presenze di questa classe →
      </button>
    </Modal>
  );
}
