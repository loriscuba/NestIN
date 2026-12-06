import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ASSIGN_MODE_LABEL, SECTIONS, SECTION_IDS, STRUCTURES, classOfKid, initials, useClasses, visibleClasses, type SchoolClass, type SectionId } from '@nestin/shared';
import { useStore } from '../store';

/** Classi composte da bambini, con le maestre associate alla classe o ai singoli bambini (vedi Impostazioni). */
export function Classi() {
  const { kids } = useStore();
  const c = useClasses();
  /** solo_sezioni: una classe per sezione, gestita in automatico (si scelgono solo le maestre). */
  const solo = c.structure === 'solo_sezioni';
  const withSec = c.structure === 'sezioni_classi';
  const word = solo ? 'sezione' : 'classe';
  const list = visibleClasses(c);
  const [selPick, setSelId] = useState<number | null>(list[0]?.id ?? null);
  const selId = list.some((x) => x.id === selPick) ? selPick : list[0]?.id ?? null;
  const [newName, setNewName] = useState('');
  const [newSec, setNewSec] = useState<SectionId | ''>('');
  const sel = c.classes.find((x) => x.id === selId);
  const inClass = sel ? kids.filter((k) => sel.kidIds.includes(k.id)) : [];
  const has = (teacherId: string, link: { classId?: number; kidId?: number }) =>
    c.links.some((l) => l.teacherId === teacherId && l.classId === link.classId && l.kidId === link.kidId);
  const teachersOf = (classId: number) => c.teachers.filter((t) => has(t.id, { classId }));
  const noClass = kids.filter((k) => !classOfKid(c, k.id));
  /** Con "sezioni con classi" le classi si vedono raggruppate per sezione. */
  const groups: { title?: string; items: SchoolClass[] }[] = withSec
    ? [...SECTION_IDS.map((sec) => ({ title: SECTIONS[sec].name, items: list.filter((x) => x.sec === sec) })),
      { title: 'Senza sezione', items: list.filter((x) => !x.sec || !SECTION_IDS.includes(x.sec)) }].filter((g) => g.items.length > 0)
    : [{ items: list }];
  const renderItem = (x: SchoolClass) => (
    <button key={x.id} className={`list-btn${selId === x.id ? ' sel' : ''}`} onClick={() => setSelId(x.id)}>
      <span className={`avatar ${x.sec ?? ''}`} style={{ width: 48, height: 48, fontSize: 17, background: x.sec ? undefined : '#dde3f0' }}>{initials(x.name)}</span>
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <b>{x.name}</b>
        <span className="muted small">
          {x.kidIds.length} bambini
          {c.mode === 'class' && ` · ${teachersOf(x.id).map((t) => t.name).join(', ') || 'nessuna maestra'}`}
        </span>
      </span>
    </button>
  );

  return (
    <div className="stack">
      {c.cloudError && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{c.cloudError}</div>}
      <div className="card sun" style={{ padding: 16 }}>
        <div>
          Organizzazione: <b>{STRUCTURES.find((x) => x.id === c.structure)?.label}</b>.
          {' '}Le maestre sono associate <b>{c.mode === 'class' ? (solo ? 'alle sezioni' : 'alle classi') : 'ai singoli bambini'}</b> ({ASSIGN_MODE_LABEL[c.mode]}).
          {' '}<Link to="/impostazioni">Cambia in Impostazioni</Link>
        </div>
        {solo && <div className="small">I bambini stanno nella propria sezione: per spostarne uno cambia la sezione dalla sua scheda in Bambini.</div>}
        {!solo && noClass.length > 0 && <div className="small">{noClass.length} {noClass.length === 1 ? 'bambino non è' : 'bambini non sono'} in nessuna classe: {noClass.map((k) => k.name).join(', ')}.</div>}
      </div>
      <section className="split">
        <div className="card" style={{ padding: 20, gap: 10 }}>
          <h2>{solo ? 'Sezioni' : 'Classi'}</h2>
          {groups.map((g, gi) => (
            <div key={g.title ?? gi} className="stack" style={{ gap: 8 }}>
              {g.title && <div className="label">Sezione {g.title}</div>}
              {g.items.map(renderItem)}
            </div>
          ))}
          {list.length === 0 && <div className="muted">{solo ? 'Nessuna sezione: creale in Impostazioni.' : 'Nessuna classe: creane una qui sotto.'}</div>}
          {!solo && <form className="stack" style={{ gap: 8, marginTop: 8 }}
            onSubmit={(e) => { e.preventDefault(); if (!newName.trim() || (withSec && !newSec)) return; setSelId(c.addClass(newName, newSec || undefined)); setNewName(''); }}>
            <div className="label">Nuova classe</div>
            <input className="input" placeholder="Nome, es. Girasoli" value={newName} onChange={(e) => setNewName(e.target.value)} />
            {withSec && (
              <select className="input" value={newSec} onChange={(e) => setNewSec(e.target.value as SectionId | '')} aria-label="Sezione della classe">
                <option value="">Sezione della classe…</option>
                {SECTION_IDS.map((s) => <option key={s} value={s}>{SECTIONS[s].name}</option>)}
              </select>
            )}
            <button className="btn primary" disabled={!newName.trim() || (withSec && !newSec)}>Crea classe</button>
          </form>}
        </div>

        <div className="card" style={{ gap: 14 }}>
          {!sel && <div className="muted">Seleziona una {word}.</div>}
          {sel && (
            <>
              {solo ? <div className="big" style={{ fontSize: 26 }}>Sezione {sel.name}</div> : (
                <div className="row wrap" style={{ alignItems: 'end' }}>
                  <label className="label" style={{ flex: 1, minWidth: 200 }}>Nome della classe
                    <input key={sel.id} className="input" defaultValue={sel.name} onBlur={(e) => c.renameClass(sel.id, e.target.value)} />
                  </label>
                  {withSec && (
                    <label className="label">Sezione
                      <select className="input" value={sel.sec ?? ''} onChange={(e) => c.setClassSec(sel.id, (e.target.value || undefined) as SectionId | undefined)}>
                        {!sel.sec && <option value="">Scegli la sezione…</option>}
                        {SECTION_IDS.map((s) => <option key={s} value={s}>{SECTIONS[s].name}</option>)}
                      </select>
                    </label>
                  )}
                  <button className="btn ghost" onClick={() => {
                    if (window.confirm(`Eliminare la classe ${sel.name}? I bambini restano, senza classe.`)) { c.removeClass(sel.id); setSelId(list.find((x) => x.id !== sel.id)?.id ?? null); }
                  }}>Elimina classe</button>
                </div>
              )}
              {withSec && sel.sec && inClass.some((k) => k.sec !== sel.sec) && (
                <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
                  Alcuni bambini di questa classe sono di un’altra sezione: {inClass.filter((k) => k.sec !== sel.sec).map((k) => k.name).join(', ')}.
                </div>
              )}

              <div className="stack" style={{ gap: 8 }}>
                <div className="row between wrap">
                  <h2>Maestre</h2>
                  {c.mode === 'kid' && <span className="small muted">Per bambino: scegli le maestre di ognuno qui sotto</span>}
                </div>
                {c.teachers.length === 0 && <div className="muted small">Non ci sono Insegnanti: creale in <Link to="/utenti">Utenti</Link>.</div>}
                {c.mode === 'class' ? (
                  <div className="row wrap" style={{ gap: 8 }}>
                    {c.teachers.map((t) => {
                      const on = has(t.id, { classId: sel.id });
                      return <button key={t.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => c.setLink({ teacherId: t.id, classId: sel.id }, !on)}>{on ? '✓ ' : ''}{t.name}</button>;
                    })}
                  </div>
                ) : (
                  <div className="row wrap" style={{ gap: 8 }}>
                    <span className="small muted">Tutta la classe a:</span>
                    {c.teachers.map((t) => {
                      const all = inClass.length > 0 && inClass.every((k) => has(t.id, { kidId: k.id }));
                      return (
                        <button key={t.id} className={`chip${all ? ' on' : ''}`}
                          onClick={() => inClass.forEach((k) => c.setLink({ teacherId: t.id, kidId: k.id }, !all))}>{all ? '✓ ' : ''}{t.name}</button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="stack" style={{ gap: 8 }}>
                <h2>Bambini della {word} · {inClass.length}</h2>
                {inClass.length === 0 && <div className="muted small">Nessun bambino: aggiungili dall’elenco qui sotto.</div>}
                {inClass.map((k) => (
                  <div key={k.id} className="row between wrap" style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 8 }}>
                    <span><b>{k.name}</b> <span className="muted small">{c.structure === 'sezioni_classi' ? `${SECTIONS[k.sec]?.name ?? k.sec} · ` : ''}{k.eta}</span></span>
                    <span className="row wrap" style={{ gap: 6 }}>
                      {c.mode === 'kid' && c.teachers.map((t) => {
                        const on = has(t.id, { kidId: k.id });
                        return (
                          <button key={t.id} className={`chip${on ? ' on' : ''}`} style={{ minHeight: 36, padding: '0 12px' }} aria-pressed={on}
                            onClick={() => c.setLink({ teacherId: t.id, kidId: k.id }, !on)}>{t.name}</button>
                        );
                      })}
                      {!solo && <button className="btn ghost" onClick={() => c.setKids(sel.id, [k.id], false)}>Togli</button>}
                    </span>
                  </div>
                ))}
              </div>

              {!solo && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="row between wrap">
                  <h2>Aggiungi bambini</h2>
                  {withSec && sel.sec && (() => {
                    const same = kids.filter((k) => k.sec === sel.sec && !sel.kidIds.includes(k.id)).map((k) => k.id);
                    return same.length > 0 && <button className="btn outline" onClick={() => c.setKids(sel.id, same, true)}>+ Tutta la sezione {SECTIONS[sel.sec].name} ({same.length})</button>;
                  })()}
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  {kids.filter((k) => !sel.kidIds.includes(k.id) && (!withSec || !sel.sec || k.sec === sel.sec)).map((k) => {
                    const other = classOfKid(c, k.id);
                    return (
                      <button key={k.id} className="chipkid" onClick={() => c.setKids(sel.id, [k.id], true)} title={other ? `Sposta da ${other.name}` : 'Aggiungi'}>
                        <b>+ {k.name}</b>
                        <span className="small muted">{other ? `ora in ${other.name}` : 'senza classe'}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="small muted">
                  Un bambino sta in una sola classe: aggiungendolo qui viene tolto dall’altra.
                  {withSec && sel.sec && ` Qui compaiono solo i bambini della sezione ${SECTIONS[sel.sec]?.name ?? sel.sec}.`}
                </div>
              </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
