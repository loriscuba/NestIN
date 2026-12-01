import { forwardRef, useState } from 'react';
import { SECTIONS, SECTION_IDS, eur2 } from '@nestin/shared';
import { useStore } from '../store';

interface Props {
  /** Corsi già scelti (es. dal pulsante "Assegna" del listino) */
  courseIds: number[];
  setCourseIds: (ids: number[]) => void;
}

/**
 * Assegnazione rapida: scegli uno o più corsi del listino, tocca i bambini (o un'intera sezione)
 * e assegna o togli in un colpo solo. Le fatture del mese useranno i corsi assegnati.
 */
export const AssegnaCorsi = forwardRef<HTMLDivElement, Props>(function AssegnaCorsi({ courseIds, setCourseIds }, ref) {
  const { courses, kids, enrollments, setEnroll } = useStore();
  const [kidIds, setKidIds] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [done, setDone] = useState('');

  const chosen = courses.filter((c) => courseIds.includes(c.id));
  const price = chosen.reduce((a, c) => a + c.price, 0);
  const match = (name: string) => name.toLowerCase().includes(q.trim().toLowerCase());
  const has = (kidId: number, cid: number) => (enrollments[kidId] ?? []).includes(cid);
  /** Bambini selezionati che non hanno ancora tutti i corsi scelti / che ne hanno almeno uno */
  const toAdd = kidIds.filter((k) => chosen.some((c) => !has(k, c.id)));
  const toRemove = kidIds.filter((k) => chosen.some((c) => has(k, c.id)));
  const extra = kidIds.reduce((a, k) => a + chosen.filter((c) => !has(k, c.id)).reduce((s, c) => s + c.price, 0), 0);

  const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const pickCourse = (id: number) => { setCourseIds(toggle(courseIds, id)); setDone(''); };
  const pickKid = (id: number) => { setKidIds((ks) => toggle(ks, id)); setDone(''); };
  const pickSection = (ids: number[]) => {
    const all = ids.every((id) => kidIds.includes(id));
    setKidIds((ks) => (all ? ks.filter((k) => !ids.includes(k)) : [...ks, ...ids.filter((id) => !ks.includes(id))]));
    setDone('');
  };
  const names = chosen.map((c) => c.name).join(', ');
  const apply = (on: boolean) => {
    const target = on ? toAdd : toRemove;
    if (!target.length || !chosen.length) return;
    setEnroll(target, courseIds, on);
    const n = target.length === 1 ? '1 bambino' : `${target.length} bambini`;
    setDone(on ? `${names} assegnato a ${n}. Entra nelle prossime fatture.` : `${names} tolto a ${n}.`);
    setKidIds([]);
  };

  return (
    <div className="card" ref={ref} id="assegna">
      <div>
        <h2>Assegnazione rapida</h2>
        <div className="muted small">1. Scegli i corsi · 2. Tocca i bambini o un'intera sezione · 3. Assegna. Le fatture del mese li aggiungono alla retta.</div>
      </div>

      <div>
        <div className="label">Corsi</div>
        <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
          {courses.map((c) => {
            const on = courseIds.includes(c.id);
            return (
              <button key={c.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pickCourse(c.id)}>
                {c.name} · {eur2(c.price)}
              </button>
            );
          })}
          {courses.length === 0 && <span className="muted">Nessun corso a listino.</span>}
        </div>
      </div>

      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="label">Bambini {kidIds.length > 0 && <span className="muted">· {kidIds.length} selezionati</span>}</div>
        <div className="row" style={{ gap: 8 }}>
          <input className="input" style={{ width: 200 }} placeholder="Cerca per nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca bambino" />
          {kidIds.length > 0 && <button className="btn ghost" onClick={() => setKidIds([])}>Deseleziona</button>}
        </div>
      </div>
      {SECTION_IDS.map((sec) => {
        const group = kids.filter((k) => k.sec === sec && match(k.name));
        if (!group.length) return null;
        const ids = group.map((k) => k.id);
        const all = ids.every((id) => kidIds.includes(id));
        return (
          <div key={sec} className="assign-sec">
            <div className="row" style={{ gap: 10 }}>
              <span className={`badge ${sec}`}>{SECTIONS[sec].name}</span>
              <button className="btn ghost small" onClick={() => pickSection(ids)}>{all ? 'Togli la sezione' : 'Tutta la sezione'}</button>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              {group.map((k) => {
                const on = kidIds.includes(k.id);
                const already = chosen.length > 0 && chosen.every((c) => has(k.id, c.id));
                return (
                  <button key={k.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pickKid(k.id)} title={already ? 'Ha già i corsi scelti' : undefined}>
                    {k.name}{already && ' ✓'}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="row wrap" style={{ gap: 10, borderTop: '1px solid var(--line-soft)', paddingTop: 14 }}>
        <button className="btn primary" disabled={!chosen.length || !toAdd.length} onClick={() => apply(true)}>
          Assegna{toAdd.length ? ` a ${toAdd.length}` : ''}
        </button>
        <button className="btn outline" disabled={!chosen.length || !toRemove.length} onClick={() => apply(false)}>
          Togli{toRemove.length ? ` a ${toRemove.length}` : ''}
        </button>
        <span className="muted small" aria-live="polite">
          {done || (chosen.length && kidIds.length
            ? `${eur2(price)} al mese a bambino · +${eur2(extra)} al mese in fattura`
            : 'Seleziona almeno un corso e un bambino.')}
        </span>
      </div>
    </div>
  );
});
