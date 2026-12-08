import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ASSIGN_MODE_LABEL, SECTIONS, SECTION_IDS, STRUCTURES, classOfKid, initials, newSectionId, saveSection, useClasses, useCloud, visibleClasses, type SchoolClass, type SectionId } from '@nestin/shared';
import { useStore } from '../store';

/** Classi composte da bambini, con le maestre associate alla classe o ai singoli bambini (vedi Impostazioni). */
export function Classi() {
  const { kids, moveKid } = useStore();
  const c = useClasses();
  const cloud = useCloud();
  /** solo_sezioni: una classe per sezione, gestita in automatico (si scelgono solo le maestre). */
  const solo = c.structure === 'solo_sezioni';
  const withSec = c.structure === 'sezioni_classi';
  const word = solo ? 'sezione' : 'classe';
  const all = visibleClasses(c);
  /** Cerca per nome della classe, della sezione, di un bambino o di una maestra. */
  const [q, setQ] = useState('');
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const needle = norm(q.trim());
  const matches = (x: SchoolClass) => !needle || [
    x.name, x.sec ? SECTIONS[x.sec]?.name ?? '' : '',
    ...kids.filter((k) => x.kidIds.includes(k.id)).map((k) => k.name),
    ...c.teachers.filter((t) => c.links.some((l) => l.teacherId === t.id && l.classId === x.id)).map((t) => t.name)
  ].some((t) => norm(t).includes(needle));
  const list = all.filter(matches);
  /** Bambini della classe il cui nome corrisponde alla ricerca: si mostrano sotto la classe e si evidenziano nel dettaglio. */
  const kidHit = (name: string) => !!needle && norm(name).includes(needle);
  const kidsFound = (x: SchoolClass) => needle ? kids.filter((k) => x.kidIds.includes(k.id) && kidHit(k.name)) : [];
  /** Evidenzia la parte del nome cercata (tutto il nome se gli accenti cambiano la lunghezza). */
  const hl = (name: string) => {
    const n = norm(name);
    const i = n.indexOf(needle);
    if (!needle || i < 0) return name;
    if (n.length !== name.length) return <mark className="hit">{name}</mark>;
    return <>{name.slice(0, i)}<mark className="hit">{name.slice(i, i + needle.length)}</mark>{name.slice(i + needle.length)}</>;
  };
  /** Nuova sezione con le classi da associare (i bambini di quelle classi passano alla nuova sezione). */
  const [secForm, setSecForm] = useState<{ name: string; color: string; classIds: number[] } | null>(null);
  const [secMsg, setSecMsg] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);
  const createSection = async () => {
    if (!secForm) return;
    setSecBusy(true); setSecMsg(null);
    const id = newSectionId(secForm.name);
    const err = await saveSection({ id, name: secForm.name, tag: '', desc: '', capacity: 0, educatrici: 0, retta: 0, color: secForm.color }, cloud.userId);
    if (err) { setSecMsg(err); setSecBusy(false); return; }
    let kidErr: string | null = null;
    for (const cid of secForm.classIds) {
      c.setClassSec(cid, id);
      const cls = c.classes.find((x) => x.id === cid);
      for (const kid of cls?.kidIds ?? []) kidErr = (await moveKid(kid, id)) ?? kidErr;
    }
    setSecBusy(false); setSecForm(null);
    setSecMsg(kidErr ? `Sezione creata, ma alcuni bambini non sono stati spostati: ${kidErr}` : `Sezione ${secForm.name.trim()} creata${secForm.classIds.length ? ` con ${secForm.classIds.length} ${secForm.classIds.length === 1 ? 'classe' : 'classi'}` : ''}.`);
  };
  const [selPick, setSelId] = useState<number | null>(list[0]?.id ?? null);
  const selId = list.some((x) => x.id === selPick) ? selPick : list[0]?.id ?? null;
  const [newName, setNewName] = useState('');
  const [newSec, setNewSec] = useState<SectionId | ''>('');
  const sel = c.classes.find((x) => x.id === selId);
  /** Con "sezioni con classi" la sezione del bambino è quella della sua classe: si allinea qui, non dalla scheda del bambino. */
  const [alignMsg, setAlignMsg] = useState<string | null>(null);
  const alignKids = async (kidIds: number[], sec: SectionId | undefined) => {
    if (!withSec || !sec) return;
    let err: string | null = null;
    for (const id of kidIds) if (kids.find((k) => k.id === id)?.sec !== sec) err = (await moveKid(id, sec)) ?? err;
    setAlignMsg(err && `Classe aggiornata, ma la sezione di alcuni bambini non è cambiata: ${err}`);
  };
  const addKids = (classId: number, kidIds: number[]) => {
    c.setKids(classId, kidIds, true);
    void alignKids(kidIds, c.classes.find((x) => x.id === classId)?.sec);
  };
  const changeClassSec = (classId: number, sec: SectionId | undefined) => {
    c.setClassSec(classId, sec);
    void alignKids(c.classes.find((x) => x.id === classId)?.kidIds ?? [], sec);
  };
  const inClass = sel ? kids.filter((k) => sel.kidIds.includes(k.id)) : [];
  const has = (teacherId: string, link: { classId?: number; kidId?: number }) =>
    c.links.some((l) => l.teacherId === teacherId && l.classId === link.classId && l.kidId === link.kidId);
  const teachersOf = (classId: number) => c.teachers.filter((t) => has(t.id, { classId }));
  const noClass = kids.filter((k) => !classOfKid(c, k.id));
  /** Con "sezioni con classi" le classi si vedono raggruppate per sezione. */
  const groups: { title?: string; sec?: SectionId; items: SchoolClass[] }[] = withSec
    ? [...SECTION_IDS.map((sec) => ({ title: SECTIONS[sec].name, sec, items: list.filter((x) => x.sec === sec) })),
      { title: 'Senza sezione', items: list.filter((x) => !x.sec || !SECTION_IDS.includes(x.sec)) }].filter((g) => g.items.length > 0)
    : [{ items: list }];
  const renderItem = (x: SchoolClass) => (
    <button key={x.id} className={`list-btn${selId === x.id ? ' sel' : ''}`} onClick={() => setSelId(x.id)}
      style={x.sec && SECTIONS[x.sec] ? { borderLeft: `6px solid ${SECTIONS[x.sec].color}` } : undefined}>
      <span className={`avatar ${x.sec ?? ''}`} style={{ width: 48, height: 48, fontSize: 17, background: x.sec ? undefined : '#dde3f0' }}>{initials(x.name)}</span>
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <b>{x.name}</b>
        <span className="muted small">
          {x.kidIds.length} bambini
          {c.mode === 'class' && ` · ${teachersOf(x.id).map((t) => t.name).join(', ') || 'nessuna maestra'}`}
        </span>
        {kidsFound(x).length > 0 && (
          <span className="row wrap" style={{ gap: 6, marginTop: 6 }}>
            {kidsFound(x).map((k) => <span key={k.id} className="kid-hit">🧒 {hl(k.name)}</span>)}
          </span>
        )}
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
          {all.length > 0 && (
            <input className="input" type="search" placeholder={`Cerca ${solo ? 'sezione' : 'classe'}, bambino o maestra…`} value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Cerca" />
          )}
          {needle && <div className="small muted">{list.length} {list.length === 1 ? 'risultato' : 'risultati'} su {all.length}</div>}
          {groups.map((g, gi) => (
            <div key={g.title ?? gi} className="stack" style={{ gap: 8 }}>
              {g.title && (
                <div className="label row" style={{ gap: 8, alignItems: 'center' }}>
                  {g.sec && <span aria-hidden style={{ width: 14, height: 14, borderRadius: 4, background: SECTIONS[g.sec]?.color }} />}
                  Sezione {g.title}
                </div>
              )}
              {g.items.map(renderItem)}
            </div>
          ))}
          {needle && list.length === 0 && <div className="muted">Nessuna {word} trovata.</div>}
          {!needle && list.length === 0 && <div className="muted">{solo ? 'Nessuna sezione: creale in Impostazioni.' : 'Nessuna classe: creane una qui sotto.'}</div>}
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
          {withSec && !secForm && <button className="btn outline" onClick={() => { setSecMsg(null); setSecForm({ name: '', color: '#46bdc6', classIds: [] }); }}>+ Nuova sezione</button>}
          {withSec && secForm && (
            <form className="stack" style={{ gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); void createSection(); }}>
              <div className="label">Nuova sezione</div>
              <div className="row" style={{ gap: 8 }}>
                <input className="input" style={{ flex: 1 }} placeholder="Nome, es. Red" value={secForm.name} onChange={(e) => setSecForm({ ...secForm, name: e.target.value })} />
                <input type="color" value={secForm.color} onChange={(e) => setSecForm({ ...secForm, color: e.target.value })} aria-label="Colore della sezione"
                  style={{ width: 52, height: 44, padding: 2, border: '1px solid var(--line-soft)', borderRadius: 10, background: 'none' }} />
              </div>
              <div className="small muted">Classi da associare (i loro bambini passano a questa sezione):</div>
              <div className="stack" style={{ gap: 4, maxHeight: 240, overflowY: 'auto' }}>
                {all.map((x) => {
                  const on = secForm.classIds.includes(x.id);
                  return (
                    <label key={x.id} className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <input type="checkbox" checked={on} onChange={() => setSecForm({ ...secForm, classIds: on ? secForm.classIds.filter((i) => i !== x.id) : [...secForm.classIds, x.id] })} />
                      <span>{x.name}</span>
                    </label>
                  );
                })}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn primary" disabled={!secForm.name.trim() || secBusy}>{secBusy ? 'Creo…' : 'Crea sezione'}</button>
                <button type="button" className="btn ghost" onClick={() => setSecForm(null)}>Annulla</button>
              </div>
            </form>
          )}
          {secMsg && <div className="small">{secMsg}</div>}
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
                      <select className="input" value={sel.sec ?? ''} onChange={(e) => changeClassSec(sel.id, (e.target.value || undefined) as SectionId | undefined)}>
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
                  Alcuni bambini di questa classe sono di un’altra sezione: {inClass.filter((k) => k.sec !== sel.sec).map((k) => k.name).join(', ')}.{' '}
                  <button className="btn outline sm" onClick={() => void alignKids(inClass.map((k) => k.id), sel.sec)}>Porta tutti in {SECTIONS[sel.sec]?.name ?? sel.sec}</button>
                </div>
              )}
              {alignMsg && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{alignMsg}</div>}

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
                {[...inClass].sort((a, b) => Number(kidHit(b.name)) - Number(kidHit(a.name))).map((k) => (
                  <div key={k.id} className={`row between wrap${kidHit(k.name) ? ' kid-row-hit' : ''}`} style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 8 }}>
                    <span><b>{hl(k.name)}</b> <span className="muted small">{c.structure === 'sezioni_classi' ? `${SECTIONS[k.sec]?.name ?? k.sec} · ` : ''}{k.eta}</span></span>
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
                    return same.length > 0 && <button className="btn outline" onClick={() => addKids(sel.id, same)}>+ Tutta la sezione {SECTIONS[sel.sec].name} ({same.length})</button>;
                  })()}
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  {kids.filter((k) => !sel.kidIds.includes(k.id) && (!withSec || !sel.sec || k.sec === sel.sec || !classOfKid(c, k.id))).map((k) => {
                    const other = classOfKid(c, k.id);
                    return (
                      <button key={k.id} className="chipkid" onClick={() => addKids(sel.id, [k.id])} title={other ? `Sposta da ${other.name}` : 'Aggiungi'}>
                        <b>+ {k.name}</b>
                        <span className="small muted">{other ? `ora in ${other.name}` : 'senza classe'}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="small muted">
                  Un bambino sta in una sola classe: aggiungendolo qui viene tolto dall’altra.
                  {withSec && sel.sec && ` Qui compaiono i bambini della sezione ${SECTIONS[sel.sec]?.name ?? sel.sec} e quelli ancora senza classe: la sezione del bambino diventa quella della classe.`}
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
