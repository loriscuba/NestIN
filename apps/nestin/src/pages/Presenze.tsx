import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  SECTIONS, SECTION_IDS, WEEKDAY_LONG, classSchedule, classShortName, classesOfTeacher, kidsOfTeacher, loadMeTeacher,
  useClasses, useCloud, type SchoolClass, type SectionId
} from '@nestin/shared';
import { useStore } from '../store';
import { todayRome } from '../opsSync';
import { isoWeekday, longDate, useAttendanceRange } from '../attendance';
import { ClassPresenze } from './ClassPresenze';
import { PresenzeReport } from './PresenzeReport';

type Tab = 'classe' | 'sezione' | 'report';

/**
 * Presenze: per classe (appello delle classi del giorno, come dall'Agenda settimanale),
 * per sezione (tutti i bambini di oggi) e report per classe / giorno / bambino.
 * Tutte le viste leggono e scrivono la stessa tabella (data + bambino + classe).
 * L'Insegnante vede solo i bambini e le classi a lei collegati (anche le regole RLS lo impongono).
 */
export function Presenze() {
  const loc = useLocation();
  const st = (loc.state as { sec?: SectionId; tab?: Tab; classId?: number } | null) ?? {};
  const { kids, togglePresent, allPresent, role } = useStore();
  const cloud = useCloud();
  const cls = useClasses();
  const admin = role === 'segreteria';
  const meId = admin ? undefined : cloud.role === 'staff' ? cloud.userId ?? undefined : loadMeTeacher();

  /** Classi e bambini che l'utente segue: tutto per l'Amministratore, i propri per l'Insegnante. */
  const myClasses = useMemo<SchoolClass[]>(() => {
    if (!meId) return cls.classes;
    const mine = classesOfTeacher(cls, meId);
    return mine.length ? mine : cls.classes;
  }, [cls, meId]);
  const myKids = useMemo(() => {
    if (!meId) return null;
    const ids = kidsOfTeacher(cls, meId);
    return ids.length ? new Set(ids) : null;
  }, [cls, meId]);

  const hasClasses = cls.classes.length > 0;
  const [tab, setTab] = useState<Tab>(st.tab ?? (st.sec ? 'sezione' : hasClasses ? 'classe' : 'sezione'));
  const curTab: Tab = !hasClasses && tab !== 'sezione' && tab !== 'report' ? 'sezione' : tab;

  return (
    <section className="stack">
      <div className="row wrap" role="tablist" aria-label="Vista presenze" style={{ gap: 8 }}>
        {hasClasses && <button role="tab" aria-selected={curTab === 'classe'} className={`chip${curTab === 'classe' ? ' on' : ''}`} onClick={() => setTab('classe')}>Per classe</button>}
        <button role="tab" aria-selected={curTab === 'sezione'} className={`chip${curTab === 'sezione' ? ' on' : ''}`} onClick={() => setTab('sezione')}>Per sezione</button>
        <button role="tab" aria-selected={curTab === 'report'} className={`chip${curTab === 'report' ? ' on' : ''}`} onClick={() => setTab('report')}>Report</button>
      </div>

      {curTab === 'classe' && <PerClasse classes={myClasses} />}
      {curTab === 'sezione' && <PerSezione initial={st.sec} kids={myKids ? kids.filter((k) => myKids.has(k.id)) : kids}
        togglePresent={togglePresent} allPresent={allPresent} />}
      {curTab === 'report' && <PresenzeReport classes={myClasses} initialClassId={st.classId} />}
    </section>
  );
}

/** Classi che hanno lezione nel giorno scelto (oggi di base): un tocco apre l'appello. */
function PerClasse({ classes }: { classes: SchoolClass[] }) {
  const { can } = useStore();
  const today = todayRome();
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState<number | null>(null);
  const wd = isoWeekday(day);
  const { rows } = useAttendanceRange(day, day);
  const state = useMemo(() => new Map(rows.map((r) => [r.kidId, r.present])), [rows]);

  const list = classes
    .map((c) => ({ c, s: classSchedule(c) }))
    .filter((x) => !x.s || x.s.day === wd)
    .sort((a, b) => (a.s ? 0 : 1) - (b.s ? 0 : 1) || (a.s?.start ?? '').localeCompare(b.s?.start ?? '') || a.c.name.localeCompare(b.c.name, 'it'));
  const withLesson = list.filter((x) => x.s);
  const noSchedule = list.filter((x) => !x.s);

  const Item = ({ c, s }: { c: SchoolClass; s: ReturnType<typeof classSchedule> }) => {
    const secName = c.sec ? SECTIONS[c.sec]?.name : undefined;
    const color = c.sec ? SECTIONS[c.sec]?.color : undefined;
    const p = c.kidIds.filter((k) => state.get(k) === true).length;
    const a = c.kidIds.filter((k) => state.get(k) === false).length;
    const done = p + a;
    return (
      <button type="button" className="ws-class click" style={color ? { borderLeftColor: color } : undefined} onClick={() => setOpen(c.id)}>
        {s && <div className="ws-time">{s.start}–{s.end}</div>}
        <div className="ws-name">{classShortName(c, secName)}</div>
        <div className="ws-meta">
          {secName && <span className={`badge ${c.sec}`}>{secName}</span>}
          <span className="muted small">{c.kidIds.length} {c.kidIds.length === 1 ? 'bambino' : 'bambini'}</span>
        </div>
        {done > 0
          ? <span className="ws-att">✓ {p} presenti · {a} assenti{done < c.kidIds.length ? ` · ${c.kidIds.length - done} da segnare` : ''}</span>
          : <span className="muted small">Appello da fare</span>}
      </button>
    );
  };

  return (
    <>
      <div className="card" style={{ gap: 10 }}>
        <div className="att-filters">
          <label className="ag-field" style={{ maxWidth: 240 }}>
            <span className="small muted">Giorno</span>
            <input className="input" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </label>
          <div className="muted" style={{ paddingBottom: 10 }}>{longDate(day)}{day === today ? ' · oggi' : ''}</div>
        </div>
        <div className="muted small">
          {withLesson.length
            ? `${withLesson.length} ${withLesson.length === 1 ? 'classe' : 'classi'} di ${WEEKDAY_LONG[wd - 1].toLowerCase()}: tocca una classe per segnare chi è presente.`
            : `Nessuna classe di ${WEEKDAY_LONG[wd - 1].toLowerCase()}. Scegli un altro giorno, o usa “Per sezione”.`}
        </div>
      </div>
      {withLesson.length > 0 && <div className="att-classes">{withLesson.map((x) => <Item key={x.c.id} {...x} />)}</div>}
      {noSchedule.length > 0 && (
        <div className="card" style={{ gap: 10 }}>
          <strong>Classi senza giorno fisso</strong>
          <div className="att-classes">{noSchedule.map((x) => <Item key={x.c.id} {...x} />)}</div>
        </div>
      )}
      <ClassPresenze c={classes.find((c) => c.id === open) ?? null} day={day} canEdit={can('presenze')} onClose={() => setOpen(null)} />
    </>
  );
}

/** Vista storica: tutti i bambini di una sezione, presenze di oggi. */
function PerSezione({ initial, kids, togglePresent, allPresent }: {
  initial?: SectionId;
  kids: ReturnType<typeof useStore>['kids'];
  togglePresent: (id: number) => void;
  allPresent: (ids: number[]) => void;
}) {
  const secs = SECTION_IDS.filter((id) => kids.some((k) => k.sec === id));
  const [sec, setSec] = useState<SectionId>(initial ?? secs[0] ?? SECTION_IDS[0]);
  const cur = secs.includes(sec) ? sec : secs[0] ?? sec;
  const list = kids.filter((k) => k.sec === cur).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  const cols = 'minmax(0,3fr) minmax(0,2fr) minmax(0,2fr) minmax(0,2fr)';

  return (
    <>
      <div className="row wrap" style={{ gap: 8 }}>
        {secs.map((id) => (
          <button key={id} className={`chip${cur === id ? ' on' : ''}`} onClick={() => setSec(id)}>{SECTIONS[id]?.name}</button>
        ))}
      </div>
      <div className="card">
        <div className="row between wrap">
          <h2>Sezione {SECTIONS[cur]?.name} · oggi</h2>
          <div className="row">
            <span className="badge ok" style={{ fontSize: 16, padding: '6px 14px' }}>{list.filter((k) => k.present).length} presenti su {list.length}</span>
            <button className="btn outline" onClick={() => allPresent(list.map((k) => k.id))}>Segna tutti presenti</button>
          </div>
        </div>
        <div className="table-head" style={{ gridTemplateColumns: cols }}><span>Bambino</span><span>Età</span><span>Ingresso</span><span>Stato</span></div>
        {list.map((k) => (
          <div key={k.id} className="table-row" style={{ gridTemplateColumns: cols }}>
            <b>{k.name}</b>
            <span className="muted">{k.eta}</span>
            <span>{k.present ? k.ingresso : '—'}</span>
            <button className={`btn ${k.present ? 'ok' : 'warn'}`} style={{ borderRadius: 12, padding: 0 }} onClick={() => togglePresent(k.id)}>
              {k.present ? 'Presente' : 'Assente'}
            </button>
          </div>
        ))}
        {list.length === 0 && <div className="muted">Nessun bambino in questa sezione.</div>}
      </div>
    </>
  );
}
