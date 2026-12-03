import { useState } from 'react';
import { MODULES, usePerms } from '../permissions';

/**
 * Moduli dell'applicazione: solo il superuser li accende o li spegne.
 * Un modulo spento sparisce dal menu di tutti (Amministratori compresi) e i suoi dati
 * non sono più leggibili né modificabili dal personale (regole RLS).
 */
export function Moduli() {
  const { modules, superuser, setModule } = usePerms();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (!superuser) {
    return <div className="card sun"><strong>Riservato al superuser</strong><div className="muted">Solo il superuser può accendere o spegnere i moduli.</div></div>;
  }
  const toggle = async (key: (typeof MODULES)[number]['key'], on: boolean) => {
    setBusy(key);
    setErr(await setModule(key, on));
    setBusy(null);
  };
  return (
    <div className="stack">
      <div className="card">
        <h2>Moduli accesi</h2>
        <div className="muted">Spegni un modulo e sparisce per tutti, anche per gli Amministratori. Riaccendilo e torna come prima, con i permessi che aveva.</div>
        {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}
        <div className="stack" style={{ gap: 8 }}>
          {MODULES.map((m) => {
            const on = modules[m.key] !== false;
            return (
              <label key={m.key} className={`flagchk${on ? ' on' : ''}`} style={{ alignItems: 'flex-start', padding: '12px 18px', borderRadius: 16 }}>
                <input type="checkbox" checked={on} disabled={busy === m.key} onChange={(e) => void toggle(m.key, e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <b>{m.label} · {on ? 'acceso' : 'spento'}</b>
                  <span className="small" style={{ fontWeight: 400 }}>{m.why}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="small muted">Panoramica, Utenti, Permessi e Moduli restano sempre accesi.</div>
      </div>
    </div>
  );
}
