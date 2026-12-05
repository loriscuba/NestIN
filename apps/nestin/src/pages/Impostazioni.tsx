import { Link } from 'react-router-dom';
import { ASSIGN_MODE_LABEL, SCHOOL, useClasses, type AssignMode } from '@nestin/shared';
import { SezioniScuola } from './SezioniScuola';

const MODES: { id: AssignMode; desc: string }[] = [
  { id: 'class', desc: 'Ogni maestra segue una o più classi intere. I bambini nuovi di una classe passano subito alle sue maestre.' },
  { id: 'kid', desc: 'Ogni maestra segue dei bambini scelti uno per uno, anche di classi diverse (es. sostegno, corsi, gruppi misti).' }
];

/** Impostazioni generali della scuola: scheda della scuola, sezioni (nome, posti, retta…) e come si associano le maestre. */
export function Impostazioni() {
  const c = useClasses();
  return (
    <div className="stack">
      <div className="card" style={{ gap: 12 }}>
        <h2>{SCHOOL.name}</h2>
        <div className="muted">
          Tel. <a href={`tel:+39${SCHOOL.phone.replace(/\s/g, '')}`}>{SCHOOL.phone}</a> · <a href={SCHOOL.web} target="_blank" rel="noreferrer">sito</a> · <a href={SCHOOL.social.facebook} target="_blank" rel="noreferrer">Facebook</a> · <a href={SCHOOL.social.instagram} target="_blank" rel="noreferrer">Instagram</a>
        </div>
        {SCHOOL.sedi.map((s) => (
          <div key={s.name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <b>{s.name}</b>
            <span>{s.address}</span>
            <span className="small">{s.what}</span>
            <span className="small muted">{s.note}</span>
          </div>
        ))}
        <div className="small"><b>Servizi:</b> {SCHOOL.servizi.join(' · ')}</div>
        <div className="small"><b>Progetti:</b> {SCHOOL.progetti.join(' · ')}</div>
        <div className="small"><b>Calendario:</b> {SCHOOL.calendario.join(' · ')}</div>
      </div>
      <SezioniScuola />
      <div className="card">
        <h2>Come si associano le maestre</h2>
        <div className="muted">Decide cosa vede ogni Insegnante e per chi può creare gli slot dei colloqui.</div>
        <div className="stack" style={{ gap: 10 }}>
          {MODES.map((m) => (
            <label key={m.id} className={`flagchk${c.mode === m.id ? ' on' : ''}`} style={{ alignItems: 'flex-start', padding: '12px 18px', borderRadius: 16 }}>
              <input type="radio" name="mode" checked={c.mode === m.id} onChange={() => c.setMode(m.id)} style={{ marginTop: 3 }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b>{ASSIGN_MODE_LABEL[m.id]}</b>
                <span className="small" style={{ fontWeight: 400 }}>{m.desc}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="small muted">
          Le associazioni fatte nell’altro modo restano salvate: se torni indietro le ritrovi. Si assegnano in <Link to="/classi">Classi</Link>.
          {c.source === 'admin' ? ' Salvato su Supabase.' : c.source === 'local' ? ' Demo senza server: non viene salvato.' : ''}
        </div>
      </div>
    </div>
  );
}
