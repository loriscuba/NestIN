import { useState } from 'react';
import { fmtDate } from '@nestin/shared';
import { dueState, useTasks, type Task as TaskItem, type TaskInput } from '../tasks';

const EMPTY: TaskInput = { title: '', notes: '', due: null, assignedTo: null };
const DUE_BADGE = { late: 'bad', today: 'warn', later: 'info' } as const;

export function dueLabel(due: string): string {
  const s = dueState(due);
  return s === 'late' ? `Scaduto il ${fmtDate(due)}` : s === 'today' ? 'Entro oggi' : `Entro il ${fmtDate(due)}`;
}

/**
 * Task condivisi da tutto il personale: chi ha la sezione li vede tutti, li crea, li spunta e li cancella.
 * I task aperti compaiono anche nel riquadro "Da fare" della Panoramica.
 */
export function Task() {
  const { tasks, people, loaded, error, add, update, setDone, remove, myId } = useTasks();
  const [form, setForm] = useState<TaskInput | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [filter, setFilter] = useState<'tutti' | 'miei'>('tutti');
  const [showDone, setShowDone] = useState(false);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const personName = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? 'Collega' : null);
  const mine = (t: TaskItem) => !t.assignedTo || t.assignedTo === myId;
  const shown = tasks.filter((t) => filter === 'tutti' || mine(t));
  const open = shown.filter((t) => !t.doneAt);
  const done = shown.filter((t) => t.doneAt);

  const close = () => { setForm(null); setEditId(null); };
  const save = async () => {
    if (!form) return;
    setBusy(true);
    const err = editId ? await update(editId, form) : await add(form);
    setBusy(false);
    setMsg(err);
    if (!err) close();
  };
  const run = async (p: Promise<string | null>) => setMsg(await p);

  const editor = form && (
    <div className="card" style={{ border: '2px solid var(--sun)' }}>
      <h2>{editId ? 'Modifica task' : 'Nuovo task'}</h2>
      <label className="label" htmlFor="task-titolo">Che cosa c’è da fare</label>
      <input id="task-titolo" className="input" maxLength={200} autoFocus value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && form.title.trim()) void save(); }}
        placeholder="Es. Chiamare il tecnico della caldaia" />
      <label className="label" htmlFor="task-note">Note (facoltative)</label>
      <textarea id="task-note" className="input" rows={3} maxLength={2000} value={form.notes}
        onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      <div className="row wrap" style={{ gap: 12 }}>
        <div className="stack" style={{ gap: 4, flex: '1 1 180px' }}>
          <label className="label" htmlFor="task-scadenza">Scadenza (facoltativa)</label>
          <input id="task-scadenza" type="date" className="input" value={form.due ?? ''}
            onChange={(e) => setForm({ ...form, due: e.target.value || null })} />
        </div>
        <div className="stack" style={{ gap: 4, flex: '1 1 220px' }}>
          <label className="label" htmlFor="task-chi">Per chi</label>
          <select id="task-chi" className="input" value={form.assignedTo ?? ''}
            onChange={(e) => setForm({ ...form, assignedTo: e.target.value || null })}>
            <option value="">Tutti</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === myId ? ' (io)' : ''}</option>)}
          </select>
        </div>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn primary" onClick={save} disabled={busy || !form.title.trim()}>{editId ? 'Salva' : 'Aggiungi'}</button>
        <button className="btn outline" onClick={close}>Annulla</button>
      </div>
    </div>
  );

  const row = (t: TaskItem) => {
    const who = personName(t.assignedTo);
    return (
      <div key={t.id} className={`card task${t.doneAt ? ' task-done' : ''}`} style={{ gap: 6 }}>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <input type="checkbox" className="task-check" checked={!!t.doneAt} aria-label={t.doneAt ? 'Segna come da fare' : 'Segna come fatto'}
            onChange={(e) => run(setDone(t.id, e.target.checked))} />
          <div className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
            <span className="task-title">{t.title}</span>
            {t.notes && <div className="muted" style={{ whiteSpace: 'pre-line' }}>{t.notes}</div>}
            <div className="row wrap" style={{ gap: 6 }}>
              {t.due && !t.doneAt && <span className={`badge ${DUE_BADGE[dueState(t.due)!]}`}>{dueLabel(t.due)}</span>}
              <span className="badge navy-soft">{who ? `Per ${who}` : 'Per tutti'}</span>
              <span className="muted small">
                {t.doneAt ? `Fatto${t.doneByName ? ` da ${t.doneByName}` : ''} il ${fmtDate(t.doneAt.slice(0, 10))}` : t.authorName ? `Aggiunto da ${t.authorName}` : ''}
              </span>
            </div>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          {confirmDel === t.id ? (
            <>
              <span className="small">Eliminarlo per tutti?</span>
              <button className="btn outline" style={{ minHeight: 36 }} onClick={() => setConfirmDel(null)}>No</button>
              <button className="btn" style={{ minHeight: 36, background: 'var(--bad-fg)', color: '#fff' }} onClick={() => { setConfirmDel(null); void run(remove(t.id)); }}>Elimina</button>
            </>
          ) : (
            <>
              {!t.doneAt && <button className="btn outline" style={{ minHeight: 36 }} onClick={() => { setEditId(t.id); setForm({ title: t.title, notes: t.notes, due: t.due, assignedTo: t.assignedTo }); }}>Modifica</button>}
              <button className="btn outline" style={{ minHeight: 36 }} onClick={() => setConfirmDel(t.id)}>Elimina</button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="stack">
      <div className="muted">I task sono condivisi da tutto il personale: chiunque li vede, li spunta quando sono fatti e li ritrova nel riquadro “Da fare” della Panoramica.</div>
      {(error || msg) && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{error ?? msg}</div>}
      {!form && (
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <button className="btn" onClick={() => { setEditId(null); setForm({ ...EMPTY }); }}>Nuovo task</button>
          <span style={{ marginLeft: 'auto' }} />
          <button className={`chip${filter === 'tutti' ? ' on' : ''}`} onClick={() => setFilter('tutti')}>Tutti</button>
          <button className={`chip${filter === 'miei' ? ' on' : ''}`} onClick={() => setFilter('miei')}>Per me</button>
        </div>
      )}
      {editor}
      {loaded && open.length === 0 && (
        <div className="card" style={{ gap: 4 }}>
          <strong>Niente da fare</strong>
          <div className="muted">{filter === 'miei' ? 'Nessun task aperto per te o per tutti.' : 'Aggiungi un task con “Nuovo task”: lo vedranno tutti i colleghi.'}</div>
        </div>
      )}
      {open.map(row)}
      {done.length > 0 && (
        <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
          {showDone ? 'Nascondi' : 'Mostra'} i task fatti ({done.length})
        </button>
      )}
      {showDone && done.map(row)}
    </section>
  );
}
