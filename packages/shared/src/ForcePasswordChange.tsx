import { useState, type FormEvent } from 'react';
import { BrandMark } from './BrandMark';
import { changePassword, signOut, useCloud } from './cloud';

/**
 * Primo accesso con la password provvisoria data dall'Amministratore: prima di entrare va cambiata.
 * Anche il database lo impone: finché la password è provvisoria l'account non vede nessun dato.
 */
export function ForcePasswordChange() {
  const cloud = useCloud();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setErr('Le due password non coincidono.'); return; }
    setBusy(true);
    setErr(await changePassword(pw));
    setBusy(false);
  };
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: 'var(--cream, #F8F4EC)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(400px, 100%)', gap: 14, padding: 28, boxShadow: '0 12px 32px rgba(23,48,94,.12)' }}>
        <BrandMark />
        <div>
          <h1 style={{ margin: 0, fontSize: 26 }}>Scegli la tua password</h1>
          <div className="muted">
            {cloud.name ? `${cloud.name}, stai` : 'Stai'} usando una password provvisoria. Per entrare in NestIN scegline una tua:
            almeno 10 caratteri, con lettere e numeri. Non usare la stessa di altri siti.
          </div>
        </div>
        <input className="input" type="password" autoComplete="new-password" placeholder="Nuova password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        <input className="input" type="password" autoComplete="new-password" placeholder="Ripeti la nuova password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
        {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal' }}>{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Salvataggio…' : 'Salva e entra'}</button>
        <button type="button" className="btn ghost" onClick={() => void signOut()}>Esci</button>
      </form>
    </div>
  );
}
