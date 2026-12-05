import { useState } from 'react';
import {
  deleteSection, eur, moveSection, newSectionId, saveSection, sectionList, sectionsLive, useClasses, useCloud,
  type SchoolSection
} from '@nestin/shared';
import { useStore } from '../store';

interface Form { id: string; name: string; tag: string; desc: string; capacity: string; educatrici: string; retta: string; color: string }
const EMPTY: Form = { id: '', name: '', tag: '', desc: '', capacity: '', educatrici: '1', retta: '', color: '#7a5cc4' };
const toForm = (s: SchoolSection): Form => ({
  id: s.id, name: s.name, tag: s.tag, desc: s.desc, capacity: String(s.capacity), educatrici: String(s.educatrici),
  retta: String(s.retta).replace('.', ','), color: s.color
});
const n = (v: string) => Number(v.replace(',', '.').trim() || 'NaN');

/**
 * Sezioni della scuola (es. Farm, Jungle, Ocean): l'Amministratore le aggiunge, le rinomina,
 * cambia posti, educatrici, retta e colore, le riordina o elimina quelle vuote.
 * Salvate su Supabase (school_sections): valgono subito in tutte le pagine e in NestApp.
 */
export function SezioniScuola() {
  const { role, kids } = useStore();
  const cloud = useCloud();
  const cls = useClasses();
  const admin = role === 'segreteria';
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = sectionList();
  const kidsIn = (id: string) => kids.filter((k) => k.sec === id).length;
  const classesIn = (id: string) => cls.classes.filter((c) => c.sec === id).length;

  const run = async (p: Promise<string | null>, after?: () => void) => {
    setBusy(true);
    const e = await p;
    setBusy(false);
    setErr(e);
    if (!e) after?.();
  };
  const submit = () => {
    if (!form) return;
    const s: SchoolSection = {
      id: form.id || newSectionId(form.name), name: form.name, tag: form.tag, desc: form.desc,
      capacity: n(form.capacity), educatrici: n(form.educatrici), retta: n(form.retta), color: form.color
    };
    void run(saveSection(s, cloud.userId), () => setForm(null));
  };
  const remove = (s: SchoolSection) => {
    if (!window.confirm(`Eliminare la sezione ${s.name}?`)) return;
    void run(deleteSection(s.id, kidsIn(s.id) + classesIn(s.id)));
  };

  return (
    <div className="card">
      <h2>Sezioni della scuola</h2>
      <div className="muted">
        Nome, età, posti, educatrici e retta mensile di ogni sezione. Le modifiche valgono subito ovunque: presenze, diario,
        rette, fatture, colloqui, avvisi e app delle famiglie. Una sezione si elimina solo quando è vuota.
      </div>
      {!sectionsLive() && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>Demo senza server: le modifiche restano solo in questa scheda e non vengono salvate.</div>}
      {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}

      <div className="stack" style={{ gap: 8 }}>
        {list.map((s, i) => (
          <div key={s.id} className="row wrap" style={{ gap: 12, padding: '12px 16px', borderRadius: 16, border: '1px solid var(--line-soft)', alignItems: 'center' }}>
            <span className={`avatar ${s.id}`} style={{ width: 44, height: 44 }} aria-hidden>{s.name.slice(0, 1)}</span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 220px' }}>
              <b>{s.name}{s.tag ? ` · ${s.tag}` : ''}</b>
              <span className="small muted">
                {s.desc ? `${s.desc} · ` : ''}{kidsIn(s.id)} bambini su {s.capacity} posti · {s.educatrici} {s.educatrici === 1 ? 'educatrice' : 'educatrici'} · retta {eur(s.retta)}/mese
              </span>
            </span>
            {admin && (
              <span className="row" style={{ gap: 6 }}>
                <button className="btn ghost small" disabled={busy || i === 0} aria-label={`Sposta ${s.name} su`} onClick={() => void run(moveSection(s.id, -1))}>↑</button>
                <button className="btn ghost small" disabled={busy || i === list.length - 1} aria-label={`Sposta ${s.name} giù`} onClick={() => void run(moveSection(s.id, 1))}>↓</button>
                <button className="btn outline small" disabled={busy} onClick={() => { setErr(null); setForm(toForm(s)); }}>Modifica</button>
                <button className="btn ghost small" disabled={busy || list.length <= 1} onClick={() => remove(s)}>Elimina</button>
              </span>
            )}
          </div>
        ))}
      </div>

      {admin && !form && (
        <button className="btn outline" style={{ alignSelf: 'flex-start' }} onClick={() => { setErr(null); setForm({ ...EMPTY }); }}>+ Aggiungi una sezione</button>
      )}
      {admin && form && (
        <div className="course-form" style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 16 }}>
          <div className="big" style={{ fontSize: 19, gridColumn: '1 / -1' }}>{form.id ? `Modifica ${list.find((s) => s.id === form.id)?.name ?? 'sezione'}` : 'Nuova sezione'}</div>
          <label><span className="label">Nome</span><input className="input" maxLength={40} placeholder="Es. Pulcini" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label><span className="label">Età o tipo</span><input className="input" placeholder="Es. 3 anni" value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} /></label>
          <label style={{ gridColumn: 'span 2' }}><span className="label">Descrizione</span><input className="input" placeholder="Es. Scuola dell’infanzia" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} /></label>
          <label><span className="label">Posti</span><input className="input" inputMode="numeric" placeholder="6" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label>
          <label><span className="label">Educatrici</span><input className="input" inputMode="numeric" placeholder="1" value={form.educatrici} onChange={(e) => setForm({ ...form, educatrici: e.target.value })} /></label>
          <label><span className="label">Retta al mese (€)</span><input className="input" inputMode="decimal" placeholder="380" value={form.retta} onChange={(e) => setForm({ ...form, retta: e.target.value })} /></label>
          <label><span className="label">Colore</span><input className="input" type="color" style={{ padding: 4, height: 48 }} value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
          <div className="row" style={{ gridColumn: '1 / -1', gap: 8 }}>
            <button className="btn primary" disabled={busy || !form.name.trim()} onClick={submit}>{form.id ? 'Salva modifiche' : 'Aggiungi la sezione'}</button>
            <button className="btn ghost" disabled={busy} onClick={() => { setForm(null); setErr(null); }}>Annulla</button>
          </div>
        </div>
      )}
      {!admin && <div className="small muted">Solo l’Amministratore modifica le sezioni.</div>}
      <div className="small muted">Per spostare un bambino in un’altra sezione apri la sua scheda in Bambini.</div>
    </div>
  );
}
