import { useMemo, useState } from 'react';
import {
  SECTIONS, SECTION_IDS, WEEKDAY_LONG, WEEKDAY_SHORT, classSchedule, classShortName, loadMeTeacher, showSections, useClasses, useCloud,
  type ClassesState, type SchoolClass, type SectionId
} from '@nestin/shared';
import { useStore } from '../store';
import { todayWeekday } from '../courseSchedule';
import { todayRome } from '../opsSync';
import { lastWeekday, useAttendanceRange } from '../attendance';
import { ClassPresenze } from './ClassPresenze';

/**
 * Agenda settimanale delle classi: tutte le classi con giorno e orario fissi, dal lunedì
 * al venerdì (sabato e domenica solo se ci sono classi). Solo da guardare: classi, bambini
 * e maestre si modificano nella pagina Classi.
 *
 * Giorno e orario: campi classes.day/start_time/end_time (ricavati dal nome, es.
 * "Green · Kid's Box 1 · Mar 16:20-17:40"), vedi classSchedule().
 * Su telefono si guarda un giorno alla volta (linguette dei giorni).
 * Con il permesso Presenze, un clic sulla classe apre l'appello (bambini con Presente/Assente)
 * dell'ultima lezione: oggi se la classe è di oggi, altrimenti l'ultimo giorno passato.
 */

type Item = { c: SchoolClass; day: number; start: string; end: string; teacherIds: string[] };

/** Maestre della classe: collegate alla classe o, con "maestre per bambino", ai suoi bambini. */
export function teachersOfClass(s: Pick<ClassesState, 'links'>, c: SchoolClass): string[] {
  const ids = new Set<string>();
  for (const l of s.links) {
    if (l.classId === c.id) ids.add(l.teacherId);
    else if (l.kidId != null && c.kidIds.includes(l.kidId)) ids.add(l.teacherId);
  }
  return [...ids];
}

export function AgendaSettimanale() {
  const { role, can } = useStore();
  const cloud = useCloud();
  const cls = useClasses();
  const admin = role === 'segreteria';
  const withSec = showSections(cls.structure);
  /** Insegnante collegata (o quella scelta nella demo) */
  const meId = admin ? undefined : cloud.role === 'staff' ? cloud.userId ?? undefined : loadMeTeacher();

  const items = useMemo<Item[]>(() => cls.classes.flatMap((c) => {
    const s = classSchedule(c);
    return s ? [{ c, ...s, teacherIds: teachersOfClass(cls, c) }] : [];
  }), [cls]);
  const noSchedule = cls.classes.filter((c) => !classSchedule(c));

  const [sec, setSec] = useState<SectionId | 'all'>('all');
  const [teacher, setTeacher] = useState('');
  const [onlyMine, setOnlyMine] = useState(true);
  const hasMine = !!meId && items.some((i) => i.teacherIds.includes(meId));
  const mineOn = !admin && hasMine && onlyMine;

  const secs = SECTION_IDS.filter((id) => items.some((i) => i.c.sec === id));
  const curSec = sec !== 'all' && secs.includes(sec) ? sec : 'all';
  const shown = items.filter((i) =>
    (curSec === 'all' || i.c.sec === curSec)
    && (!admin || !teacher || i.teacherIds.includes(teacher))
    && (!mineOn || i.teacherIds.includes(meId!)));

  const today = todayWeekday();
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || items.some((i) => i.day === d));
  const [pick, setPick] = useState(() => (days.includes(today) ? today : 1));
  const byDay = (d: number) => shown.filter((i) => i.day === d)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.c.name.localeCompare(b.c.name));
  const kidsCount = shown.reduce((a, i) => a + i.c.kidIds.length, 0);

  /** Appello: classe aperta e giorno. Amministratore tutte, Insegnante le sue classi. */
  const canAtt = can('presenze');
  const [open, setOpen] = useState<{ id: number; day: string } | null>(null);
  const openClass = open ? cls.classes.find((c) => c.id === open.id) ?? null : null;
  const todayIso = todayRome();
  const { rows: todayRows } = useAttendanceRange(todayIso, todayIso, canAtt);
  const presentToday = useMemo(() => new Set(todayRows.filter((r) => r.present).map((r) => r.kidId)), [todayRows]);

  const teacherName = (id: string) => cls.teachers.find((t) => t.id === id)?.name ?? (id === meId ? 'Tu' : '');

  const Card = ({ i }: { i: Item }) => {
    const color = i.c.sec ? SECTIONS[i.c.sec]?.color : undefined;
    const secName = i.c.sec ? SECTIONS[i.c.sec]?.name : undefined;
    const names = i.teacherIds.map(teacherName).filter(Boolean);
    const mine = !!meId && i.teacherIds.includes(meId);
    const click = canAtt && (admin || mine);
    const isToday = i.day === today;
    const nPresent = isToday ? i.c.kidIds.filter((k) => presentToday.has(k)).length : 0;
    const Tag = click ? 'button' : 'div';
    return (
      <Tag className={`ws-class${mine && !admin ? ' mine' : ''}${click ? ' click' : ''}`} style={color ? { borderLeftColor: color } : undefined}
        title={click ? `${i.c.name} · apri l'appello` : i.c.name}
        {...(click ? { type: 'button' as const, onClick: () => setOpen({ id: i.c.id, day: lastWeekday(i.day, todayIso) }) } : {})}>
        <div className="ws-time">{i.start}–{i.end}</div>
        <div className="ws-name">{classShortName(i.c, secName)}</div>
        <div className="ws-meta">
          {withSec && secName && <span className={`badge ${i.c.sec}`}>{secName}</span>}
          <span className="muted small">
            {[names.join(', '), `${i.c.kidIds.length} ${i.c.kidIds.length === 1 ? 'bambino' : 'bambini'}`].filter(Boolean).join(' · ')}
          </span>
        </div>
        {click && isToday && nPresent > 0 && <span className="ws-att">✓ {nPresent} presenti su {i.c.kidIds.length}</span>}
      </Tag>
    );
  };

  if (items.length === 0) {
    return (
      <section className="stack">
        <div className="card sun">
          <strong>Nessuna classe con giorno e orario</strong>
          <div className="muted">
            Scrivi giorno e orario nel nome della classe, nella pagina Classi, per esempio “Green · Kid’s Box 1 · Mar 16:20-17:40”.
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="stack">
      <div className="card" style={{ gap: 14 }}>
        <div className="ws-filters">
          {withSec && secs.length > 1 && (
            <div className="ws-chips" role="group" aria-label="Sezione">
              <button className={`chip${curSec === 'all' ? ' on' : ''}`} onClick={() => setSec('all')}>Tutte le sezioni</button>
              {secs.map((id) => (
                <button key={id} className={`chip${curSec === id ? ' on' : ''}`} onClick={() => setSec(id)}>
                  <span className="ws-dot" style={{ background: SECTIONS[id]?.color }} aria-hidden />{SECTIONS[id]?.name}
                </button>
              ))}
            </div>
          )}
          {admin && cls.teachers.length > 0 && (
            <label className="ag-field">
              <span className="small muted">Maestra</span>
              <select className="input" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                <option value="">Tutte le maestre</option>
                {cls.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          {!admin && hasMine && (
            <div className="ws-chips" role="group" aria-label="Quali classi">
              <button className={`chip${onlyMine ? ' on' : ''}`} onClick={() => setOnlyMine(true)}>Le mie classi</button>
              <button className={`chip${!onlyMine ? ' on' : ''}`} onClick={() => setOnlyMine(false)}>Tutte le classi</button>
            </div>
          )}
        </div>
        <div className="muted small">
          {shown.length} {shown.length === 1 ? 'classe' : 'classi'} · {kidsCount} {kidsCount === 1 ? 'bambino' : 'bambini'} · {canAtt ? 'tocca una classe per segnare le presenze' : 'solo visualizzazione'}: le classi si modificano in Classi
        </div>
      </div>

      {/* Telefono: un giorno alla volta */}
      <div className="ws-tabs" role="tablist" aria-label="Giorno" style={{ ['--ws-days' as string]: days.length }}>
        {days.map((d) => {
          const n = byDay(d).length;
          return (
            <button key={d} role="tab" aria-selected={pick === d} className={`chip${pick === d ? ' on' : ''}`} onClick={() => setPick(d)}>
              <span>{WEEKDAY_SHORT[d - 1]}</span><span className="muted small">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="ws-week" style={{ ['--ws-days' as string]: days.length }}>
        {days.map((d) => {
          const list = byDay(d);
          return (
            <div key={d} className={`ws-day${d === today ? ' today' : ''}${d === pick ? ' sel' : ''}`}>
              <div className="ws-day-h">
                <b>{WEEKDAY_LONG[d - 1]}</b>
                <span className="muted small">{list.length ? `${list.length} ${list.length === 1 ? 'classe' : 'classi'}` : 'Nessuna classe'}{d === today ? ' · oggi' : ''}</span>
              </div>
              {list.map((i) => <Card key={i.c.id} i={i} />)}
            </div>
          );
        })}
      </div>

      <ClassPresenze c={openClass} day={open?.day ?? todayIso} canEdit={canAtt} onClose={() => setOpen(null)} />

      {admin && noSchedule.length > 0 && (
        <div className="card">
          <strong>Classi senza giorno e orario ({noSchedule.length})</strong>
          <div className="muted small">Non compaiono nell’agenda: aggiungi giorno e orario al nome nella pagina Classi, es. “… · Mar 16:20-17:40”.</div>
          <div className="muted">{noSchedule.map((c) => c.name).join(', ')}</div>
        </div>
      )}
    </section>
  );
}
