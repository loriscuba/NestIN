import { forwardRef, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SECTIONS, SECTION_IDS, classOfKid, eur, eur2, groupWord, num, showClasses, showSections, useClasses, visibleClasses, type Course } from '@nestin/shared';
import { WEEKDAYS, courseWhen, courseFor } from '../courseSchedule';
import { useStore } from '../store';
import { AssegnaCorsi } from './AssegnaCorsi';
import { Modal } from '../Modal';

const EMPTY = { name: '', price: '', hours: '', desc: '', days: [] as number[], start: '', end: '', target: '', teacher: '' };
/** Settimane medie in un mese, per il costo orario indicativo. */
const WEEKS_PER_MONTH = 4.33;
const hoursLabel = (h: number): string => String(h).replace('.', ',') + (h === 1 ? ' ora' : ' ore');

export function Corsi() {
  const { courses, saveCourse, removeCourse, kids, enrollments, toggleEnroll, courseLink } = useStore();
  const byClass = courseLink === 'class';
  const cls = useClasses();
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<number | 'tutti'>('tutti');
  const [assignIds, setAssignIds] = useState<number[]>([]);
  const assignRef = useRef<HTMLDivElement>(null);
  const classRef = useRef<HTMLDivElement>(null);
  const { state } = useLocation() as { state: { assign?: number[]; classes?: boolean } | null };
  /** Arrivando dalla scheda di un bambino si apre subito l'assegnazione rapida (o i corsi delle classi) */
  useEffect(() => {
    if (state?.classes) { classRef.current?.scrollIntoView({ block: 'start' }); return; }
    if (!state?.assign) return;
    setAssignIds(state.assign);
    assignRef.current?.scrollIntoView({ block: 'start' });
  }, [state]);
  const quickAssign = (id: number) => {
    if (byClass) { classRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    setAssignIds([id]);
    assignRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const enrolled = (cid: number) => kids.filter((k) => (enrollments[k.id] ?? []).includes(cid));
  const monthly = courses.reduce((a, c) => a + enrolled(c.id).length * c.price, 0);
  const timesOk = !form.start || !form.end || form.start < form.end;
  const valid = form.name.trim() !== '' && form.price.trim() !== '' && num(form.price) >= 0 && form.hours.trim() !== '' && num(form.hours) >= 0 && timesOk;
  const toggleDay = (d: number) => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort((a, b) => a - b) }));

  const startEdit = (c: Course) => {
    setEditId(c.id);
    setSaveErr(null);
    setForm({
      name: c.name, price: String(c.price).replace('.', ','), hours: String(c.hours).replace('.', ','), desc: c.desc,
      days: c.days ?? [], start: c.start ?? '', end: c.end ?? '', teacher: c.teacher ?? '',
      target: c.classId != null ? `c:${c.classId}` : c.sec ? `s:${c.sec}` : ''
    });
  };
  const reset = () => { setEditId(null); setForm(EMPTY); setSaveErr(null); };
  const submit = async () => {
    if (!valid || saving) return;
    const [kind, val] = form.target.split(':');
    setSaving(true);
    setSaveErr(null);
    const err = await saveCourse({
      id: editId ?? Math.max(0, ...courses.map((c) => c.id)) + 1, name: form.name.trim(), price: num(form.price), hours: num(form.hours), desc: form.desc.trim(),
      days: form.days, start: form.start || undefined, end: form.end || undefined, teacher: form.teacher.trim(),
      sec: kind === 's' ? (val as Course['sec']) : undefined, classId: kind === 'c' ? Number(val) : undefined
    }).catch((e: { message?: string }) => `Non sono riuscito a salvare il corso: ${e?.message ?? 'errore sconosciuto'}.`);
    setSaving(false);
    if (err) { setSaveErr(err); return; }
    reset();
  };

  const formFields = (
    <>
          <label className="cf-name"><span className="label">Nome</span><input className="input" placeholder="Es. Corso di Inglese" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label><span className="label">Prezzo al mese (€)</span><input className="input" inputMode="decimal" placeholder="40" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
          <label><span className="label">Ore a settimana</span><input className="input" inputMode="decimal" placeholder="2" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></label>
          <label className="cf-desc"><span className="label">Descrizione</span><textarea className="input" rows={2} placeholder="Es. Per i 3–5 anni" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} /></label>
          <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">Giorni della settimana</span>
            <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Giorni della settimana">
              {WEEKDAYS.map((d) => (
                <button key={d.n} type="button" className={`btn ${form.days.includes(d.n) ? 'primary' : 'outline'}`} style={{ padding: '0 14px', fontSize: 14 }}
                  aria-pressed={form.days.includes(d.n)} onClick={() => toggleDay(d.n)}>{d.short}</button>
              ))}
            </div>
            <span className="muted small">Nei giorni scelti il corso compare nella Panoramica, tra i corsi di oggi.</span>
          </div>
          <label><span className="label">Dalle</span><input className="input" type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
          <label><span className="label">Alle</span><input className="input" type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} aria-invalid={!timesOk} /></label>
          <label><span className="label">Per chi</span>
            <select className="input" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
              <option value="">Tutti</option>
              {showSections(cls.structure) && SECTION_IDS.map((id) => <option key={id} value={`s:${id}`}>Sezione {SECTIONS[id].name}</option>)}
              {showClasses(cls.structure) && cls.classes.map((c) => <option key={c.id} value={`c:${c.id}`}>Classe {c.name}</option>)}
            </select>
          </label>
          <label><span className="label">Insegnante</span>
            <input className="input" list="course-teachers" placeholder="Es. Teacher Kate" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} />
            <datalist id="course-teachers">{cls.teachers.map((t) => <option key={t.id} value={t.name} />)}</datalist>
          </label>
    </>
  );
  const formFooter = (
    <>
      {!timesOk && <div className="small" style={{ gridColumn: '1 / -1', color: 'var(--bad-fg)' }}>L'orario di fine deve venire dopo quello di inizio.</div>}
      {!valid && timesOk && (form.name.trim() !== '' || editId != null) && <div className="muted small" style={{ gridColumn: '1 / -1' }}>Servono nome, prezzo al mese e ore a settimana (anche 0).</div>}
      {saveErr && <div className="small" role="alert" style={{ gridColumn: '1 / -1', color: 'var(--bad-fg)', fontWeight: 700 }}>{saveErr}</div>}
      <div className="row" style={{ gridColumn: '1 / -1', gap: 8 }}>
        <button className="btn primary" disabled={!valid || saving} onClick={() => void submit()}>{saving ? 'Salvataggio…' : editId != null ? 'Salva modifiche' : 'Aggiungi al listino'}</button>
        {editId != null && <button className="btn ghost" onClick={reset}>Annulla</button>}
      </div>
    </>
  );

  const listCols = 'minmax(0,3fr) minmax(0,1.2fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.3fr) minmax(0,2.8fr)';
  const shownKids = filter === 'tutti' ? kids : enrolled(filter);

  return (
    <section className="stack">
      <div className="grid3">
        <div className="card" style={{ padding: 22, gap: 4 }}><div className="label">Corsi a listino</div><div className="big" style={{ fontSize: 40 }}>{courses.length}</div><div className="muted small">{courses.reduce((a, c) => a + c.hours, 0).toString().replace('.', ',')} ore a settimana in totale</div></div>
        <div className="card" style={{ padding: 22, gap: 4 }}><div className="label">Iscrizioni</div><div className="big" style={{ fontSize: 40 }}>{courses.reduce((a, c) => a + enrolled(c.id).length, 0)}</div><div className="muted small">{kids.filter((k) => (enrollments[k.id] ?? []).length > 0).length} bambini su {kids.length} fanno almeno un corso</div></div>
        <div className="card sun" style={{ padding: 22, gap: 4 }}><div className="label" style={{ color: 'var(--warn-fg)' }}>Ricavo mensile dei corsi</div><div className="big" style={{ fontSize: 40 }}>{eur(monthly)}</div><div className="small" style={{ color: 'var(--warn-fg)' }}>Entra nelle fatture del mese insieme alla retta</div></div>
      </div>

      <div className="card">
        <h2>Listino corsi</h2>
        <div className="table-head" style={{ gridTemplateColumns: listCols }}><span>Corso</span><span>Prezzo al mese</span><span>Ore a settimana</span><span>Iscritti</span><span>Ricavo mese</span><span /></div>
        {courses.map((c) => (
          <div key={c.id} className="table-row" style={{ gridTemplateColumns: listCols }}>
            <span style={{ display: 'flex', flexDirection: 'column' }}>
              <b>{c.name}</b>
              {courseWhen(c) && <span className="small" style={{ fontWeight: 700 }}>{courseWhen(c)}{c.teacher ? ` · ${c.teacher}` : ''}{courseFor(c, cls) ? ` · ${courseFor(c, cls)}` : ''}</span>}
              <span className="muted small">{c.desc || '—'}</span>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column' }}><b>{eur2(c.price)}</b>{c.price > 0 && c.hours > 0 && <span className="muted small">≈ {eur2(c.price / (c.hours * WEEKS_PER_MONTH))} l'ora</span>}</span>
            <span>{hoursLabel(c.hours)}</span>
            <span>{enrolled(c.id).length}</span>
            <span>{eur(enrolled(c.id).length * c.price)}</span>
            <span className="row" style={{ justifySelf: 'end', gap: 6 }}>
              <button className="btn" style={{ padding: '0 14px', fontSize: 14 }} onClick={() => quickAssign(c.id)} aria-label={`Assegna ${c.name} ${byClass ? 'alle classi' : 'ai bambini'}`}>Assegna</button>
              <button className="btn outline" style={{ padding: '0 14px', fontSize: 14 }} onClick={() => startEdit(c)}>Modifica</button>
              <button className="btn ghost" style={{ fontSize: 14, color: 'var(--bad-fg)' }} onClick={() => { removeCourse(c.id); setAssignIds((ids) => ids.filter((x) => x !== c.id)); if (editId === c.id) reset(); }} aria-label={`Elimina ${c.name}`}>Elimina</button>
            </span>
          </div>
        ))}
        {courses.length === 0 && <div className="muted">Nessun corso a listino. Aggiungine uno qui sotto.</div>}

        <div className="course-form" style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 16 }}>
          <div className="big" style={{ fontSize: 19, gridColumn: '1 / -1' }}>Aggiungi un corso</div>
          {editId == null && formFields}
          {editId == null && formFooter}
        </div>
      </div>

      <Modal open={editId != null} onClose={reset} wide title={`Modifica ${courses.find((c) => c.id === editId)?.name ?? 'corso'}`}>
        <div className="course-form in-modal">
          {editId != null && formFields}
          {editId != null && formFooter}
        </div>
      </Modal>

      {byClass && <CorsiClassi ref={classRef} />}

      {!byClass && <AssegnaCorsi ref={assignRef} courseIds={assignIds} setCourseIds={setAssignIds} />}

      {!byClass && <div className="card">
        <div className="row between wrap">
          <div>
            <h2>Corsi dei bambini</h2>
            <div className="muted small">Spunta i corsi di ogni bambino: il costo si aggiunge alla retta nella fattura del mese.</div>
          </div>
          <label className="row small" style={{ gap: 8, fontWeight: 700 }}>
            Mostra
            <select className="input" style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value === 'tutti' ? 'tutti' : Number(e.target.value))}>
              <option value="tutti">Tutti i bambini</option>
              {courses.map((c) => <option key={c.id} value={c.id}>Iscritti a {c.name}</option>)}
            </select>
          </label>
        </div>
        <div className="matrix-wrap">
          <table className="matrix">
            <thead>
              <tr>
                <th>Bambino</th>
                {courses.map((c) => <th key={c.id}>{c.name}<div className="muted small">{eur2(c.price)} · {hoursLabel(c.hours)}</div></th>)}
                <th style={{ textAlign: 'right' }}>Corsi al mese</th>
              </tr>
            </thead>
            <tbody>
              {SECTION_IDS.flatMap((sec) => {
                const group = shownKids.filter((k) => k.sec === sec);
                if (group.length === 0) return [];
                return [
                  <tr key={sec} className="matrix-sec"><td colSpan={courses.length + 2}><span className={`badge ${sec}`}>{SECTIONS[sec].name}</span></td></tr>,
                  ...group.map((k) => {
                    const mine = enrollments[k.id] ?? [];
                    const tot = courses.filter((c) => mine.includes(c.id)).reduce((a, c) => a + c.price, 0);
                    return (
                      <tr key={k.id}>
                        <td><b>{k.name}</b></td>
                        {courses.map((c) => (
                          <td key={c.id}>
                            <label className="cell-chk">
                              <input type="checkbox" checked={mine.includes(c.id)} onChange={() => toggleEnroll(k.id, c.id)} aria-label={`${c.name} per ${k.name}`} />
                            </label>
                          </td>
                        ))}
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{tot ? eur2(tot) : '—'}</td>
                      </tr>
                    );
                  })
                ];
              })}
            </tbody>
          </table>
        </div>
      </div>}
    </section>
  );
}

/**
 * Corsi per classe (Impostazioni → Come si collegano i corsi): si spunta il corso sulla classe
 * e vale per tutti i suoi bambini, anche quelli che entrano dopo.
 */
const CorsiClassi = forwardRef<HTMLDivElement>(function CorsiClassi(_props, ref) {
  const { courses, kids, kidEnrollments } = useStore();
  const cls = useClasses();
  const word = groupWord(cls.structure);
  const Word = word === 'sezione' ? 'Sezione' : 'Classe';
  const list = visibleClasses(cls);
  const kidIds = new Set(kids.map((k) => k.id));
  /** Bambini in nessuna classe: tengono i propri corsi personali */
  const loose = kids.filter((k) => !classOfKid(cls, k.id));
  const looseWithCourses = loose.filter((k) => (kidEnrollments[k.id] ?? []).length > 0);
  return (
    <div className="card" ref={ref} id="corsi-classi">
      <div>
        <h2>Corsi delle {word === 'sezione' ? 'sezioni' : 'classi'}</h2>
        <div className="muted small">
          Spunta i corsi di ogni {word}: valgono per tutti i suoi bambini e il costo si aggiunge alla loro retta nella fattura del mese.
          Per tornare ai corsi bambino per bambino vai in <Link to="/impostazioni">Impostazioni</Link>.
        </div>
      </div>
      <div className="matrix-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th>{Word}</th>
              {courses.map((c) => <th key={c.id}>{c.name}<div className="muted small">{eur2(c.price)} · {hoursLabel(c.hours)}</div></th>)}
              <th style={{ textAlign: 'right' }}>A bambino al mese</th>
            </tr>
          </thead>
          <tbody>
            {list.map((cl) => {
              const mine = cls.classCourses[cl.id] ?? [];
              const n = cl.kidIds.filter((k) => kidIds.has(k)).length;
              const tot = courses.filter((c) => mine.includes(c.id)).reduce((a, c) => a + c.price, 0);
              return (
                <tr key={cl.id}>
                  <td>
                    <b>{cl.name}</b>
                    <div className="muted small">{cl.sec && showSections(cls.structure) && word !== 'sezione' && SECTIONS[cl.sec] && SECTIONS[cl.sec].name !== cl.name ? `${SECTIONS[cl.sec].name} · ` : ''}{n === 1 ? '1 bambino' : `${n} bambini`}</div>
                  </td>
                  {courses.map((c) => (
                    <td key={c.id}>
                      <label className="cell-chk">
                        <input type="checkbox" checked={mine.includes(c.id)} onChange={(e) => cls.setClassCourses([cl.id], [c.id], e.target.checked)} aria-label={`${c.name} per ${word} ${cl.name}`} />
                      </label>
                    </td>
                  ))}
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{tot ? eur2(tot) : '—'}</td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={courses.length + 2} className="muted">Nessuna {word} ancora: creale in Classi.</td></tr>}
          </tbody>
        </table>
      </div>
      {loose.length > 0 && (
        <div className="small muted">
          {loose.length === 1 ? '1 bambino non è' : `${loose.length} bambini non sono`} in nessuna {word}
          {looseWithCourses.length > 0 ? ` (${looseWithCourses.length} con corsi propri, es. famiglie «solo corsi»)` : ''}: tengono i corsi scelti nella loro scheda.
        </div>
      )}
      {cls.cloudError && <div className="small" style={{ color: 'var(--bad-fg)' }}>{cls.cloudError}</div>}
    </div>
  );
});
