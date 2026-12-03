import { useEffect, useRef, useState, type FormEvent } from 'react';
import { STAFF_ROLE_LABEL, changePassword, cloudConfigured, signIn, signOut, useCloud } from './cloud';

const ROLE_LABEL = { staff: 'Gestore', family: 'Famiglia', other: 'Account senza permessi', local: '', loading: '' } as const;

/**
 * Pulsante "Accedi" con il pannello di login a Supabase, usato da NestIN e NestApp.
 * Senza login l'app continua a funzionare con i dati di questo browser.
 */
export function CloudAccount({ who, align = 'right' }: { who: 'gestore' | 'famiglia'; align?: 'left' | 'right' }) {
  const cloud = useCloud();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!cloudConfigured) return null;

  const logged = cloud.role === 'staff' || cloud.role === 'family' || cloud.role === 'other';
  const label = cloud.role === 'loading' ? 'Collegamento…' : logged ? (who === 'famiglia' ? '☁ Account' : `☁ ${cloud.email ?? 'Collegato'}`) : '☁ Accedi';

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button type="button" className={`btn ${logged ? 'outline' : ''}`} style={{ minHeight: 40, padding: '0 16px', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {label}
      </button>
      {open && (
        <div className="card" role="dialog" aria-label="Accesso"
          style={{ position: 'absolute', top: 'calc(100% + 8px)', [align]: 0, zIndex: 50, width: 'min(320px, calc(100vw - 32px))', boxShadow: '0 12px 32px rgba(23,48,94,.18)', padding: 20, textAlign: 'left' }}>
          {logged ? <Account onDone={() => setOpen(false)} /> : <Login who={who} />}
        </div>
      )}
    </div>
  );
}

function Login({ who }: { who: 'gestore' | 'famiglia' }) {
  const cloud = useCloud();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(await signIn(email, password));
    setBusy(false);
  };
  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <strong>{who === 'gestore' ? 'Accesso personale' : 'Accesso famiglia'}</strong>
      <div className="muted" style={{ fontSize: 14 }}>
        {who === 'gestore'
          ? 'Accedi con il tuo account di Amministratore o Insegnante: vedi le sezioni del tuo ruolo e i dati si salvano online.'
          : 'Con l’accesso vedi le fatture della tua famiglia da qualsiasi dispositivo.'}
      </div>
      <input className="input" type={who === 'gestore' ? 'text' : 'email'} autoComplete="username" autoCapitalize="none" spellCheck={false}
        placeholder={who === 'gestore' ? 'Nome utente o email' : 'Email'} value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {(err || cloud.error) && <div className="badge bad" style={{ whiteSpace: 'normal' }}>{err ?? cloud.error}</div>}
      <button className="btn primary" disabled={busy}>{busy ? 'Accesso…' : 'Accedi'}</button>
      <div className="muted" style={{ fontSize: 13 }}>Senza accesso l’app funziona lo stesso, con i dati salvati in questo browser.</div>
    </form>
  );
}

function Account({ onDone }: { onDone: () => void }) {
  const cloud = useCloud();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPw, setShowPw] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const err = await changePassword(pw);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Password cambiata.' });
    if (!err) { setPw(''); setShowPw(false); }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div><span className={`badge ${cloud.role === 'other' ? 'warn' : 'ok'}`}>{cloud.staffRole ? STAFF_ROLE_LABEL[cloud.staffRole] : ROLE_LABEL[cloud.role]}</span></div>
      {cloud.name && <div><strong>{cloud.name}</strong></div>}
      <div style={{ wordBreak: 'break-all' }}><strong>{cloud.email}</strong></div>
      <div className="muted" style={{ fontSize: 14 }}>
        {cloud.role === 'other'
          ? (cloud.error ?? 'Questo account non è ancora collegato né al personale né a una famiglia.')
          : 'Dati sincronizzati online: le modifiche si vedono subito sugli altri dispositivi.'}
      </div>
      {showPw ? (
        <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input className="input" type="password" autoComplete="new-password" placeholder="Nuova password (min. 8 caratteri)" value={pw} onChange={(e) => setPw(e.target.value)} required />
          <button className="btn primary">Salva password</button>
        </form>
      ) : (
        <button type="button" className="btn outline" onClick={() => { setShowPw(true); setMsg(null); }}>Cambia password</button>
      )}
      {msg && <div className={`badge ${msg.ok ? 'ok' : 'bad'}`} style={{ whiteSpace: 'normal' }}>{msg.text}</div>}
      <button type="button" className="btn ghost" onClick={async () => { await signOut(); onDone(); }}>Esci</button>
    </div>
  );
}
