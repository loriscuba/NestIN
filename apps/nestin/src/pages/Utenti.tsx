import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { STAFF_ROLE_LABEL, cloudConfigured, staffAdmin, useCloud, type StaffRole, type StaffUser } from '@nestin/shared';
import { Link } from 'react-router-dom';
import { Modal } from '../Modal';

/** Gestione utenti del personale: solo per l'Amministratore collegato. */
export function Utenti() {
  const cloud = useCloud();
  const admin = cloud.role === 'staff' && cloud.staffRole === 'admin';
  return (
    <div className="stack">
      {admin ? <UserAdmin myId={cloud.userId!} superuser={cloud.superuser === true} /> : (
        <div className="card sun">
          <strong>Accedi come Amministratore per gestire gli utenti</strong>
          <div className="muted">
            {cloudConfigured
              ? 'Usa il pulsante ☁ Accedi in alto. Gli account e i ruoli sono salvati su Supabase.'
              : 'Il collegamento a Supabase non è configurato in questa versione.'}
          </div>
        </div>
      )}
      <div className="card">
        <h2>Chi vede cosa</h2>
        <div className="muted">Le sezioni visibili a ciascun ruolo si scelgono nella pagina <Link to="/permessi">Permessi</Link>. Le famiglie accedono separatamente da NestApp e vedono solo i propri figli.</div>
      </div>
    </div>
  );
}

type Check = { state: 'idle' | 'checking' | 'ok' | 'taken' | 'error'; msg?: string };
const IDLE: Check = { state: 'idle' };
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

/**
 * Controllo in tempo reale (dopo una breve pausa di scrittura) se email e nome utente sono già usati.
 * Lo fa il server (funzione admin-users, solo Amministratori), che guarda personale e account delle famiglie.
 * skipEmail/skipUsername: valore invariato in modifica, niente da controllare.
 */
function useLiveCheck(email: string, username: string, opts: { userId?: string; skipEmail?: boolean; skipUsername?: boolean } = {}) {
  const [emailCheck, setEmailCheck] = useState<Check>(IDLE);
  const [userCheck, setUserCheck] = useState<Check>(IDLE);
  const e = email.trim().toLowerCase();
  const u = username.trim().toLowerCase();
  const wantEmail = !opts.skipEmail && EMAIL_RE.test(e);
  const userInvalid = !opts.skipUsername && u !== '' && !USERNAME_RE.test(u);
  const wantUser = !opts.skipUsername && USERNAME_RE.test(u);

  useEffect(() => {
    if (!wantEmail) { setEmailCheck(IDLE); return; }
    setEmailCheck({ state: 'checking' });
    let live = true;
    const t = setTimeout(async () => {
      const r = await staffAdmin({ action: 'check', email: e, userId: opts.userId });
      if (!live) return;
      setEmailCheck(r.error ? { state: 'error', msg: r.error } : r.email ? { state: 'taken', msg: r.email } : { state: 'ok' });
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [e, wantEmail, opts.userId]);

  useEffect(() => {
    if (userInvalid) { setUserCheck({ state: 'taken', msg: 'Da 3 a 32 caratteri: lettere minuscole, cifre, punto, trattino o trattino basso.' }); return; }
    if (!wantUser) { setUserCheck(IDLE); return; }
    setUserCheck({ state: 'checking' });
    let live = true;
    const t = setTimeout(async () => {
      const r = await staffAdmin({ action: 'check', username: u, userId: opts.userId });
      if (!live) return;
      setUserCheck(r.error ? { state: 'error', msg: r.error } : r.username ? { state: 'taken', msg: r.username } : { state: 'ok' });
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [u, wantUser, userInvalid, opts.userId]);

  /** Blocca l'invio finché un controllo è in corso o ha trovato un doppione. */
  const blocked = emailCheck.state === 'checking' || emailCheck.state === 'taken' || userCheck.state === 'checking' || userCheck.state === 'taken';
  return { emailCheck, userCheck, blocked };
}

/** Riga sotto il campo: in verifica, libero, già usato. */
function CheckHint({ c, okText }: { c: Check; okText: string }) {
  if (c.state === 'idle') return null;
  if (c.state === 'checking') return <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Controllo…</span>;
  if (c.state === 'ok') return <span className="small" style={{ display: 'block', marginTop: 4, color: 'var(--ok-fg)' }}>✓ {okText}</span>;
  if (c.state === 'error') return <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Non riesco a controllare ora: lo verificherà il server al salvataggio.</span>;
  return <span className="small" role="alert" style={{ display: 'block', marginTop: 4, color: 'var(--bad-fg)', fontWeight: 600 }}>{c.msg}</span>;
}

function UserAdmin({ myId, superuser }: { myId: string; superuser: boolean }) {
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** Password provvisoria appena generata, da comunicare alla persona. */
  const [secret, setSecret] = useState<{ who: string; password: string } | null>(null);
  const [form, setForm] = useState({ name: '', username: '', email: '', role: 'teacher' as StaffRole });
  /**
   * "Nuova password" (solo superuser): la password provvisoria si vede nella riga dell'utente, una volta sola.
   * Resta solo in memoria in questa pagina: non si salva e sparisce con "Nascondi" o lasciando la pagina.
   */
  const [rowPw, setRowPw] = useState<{ userId: string; password: string } | null>(null);
  /** "Nuova password" da un Amministratore non superuser: email mandata alla persona. */
  const [rowMail, setRowMail] = useState<{ userId: string; email: string } | null>(null);
  const [copied, setCopied] = useState(false);
  /** Utente in modifica nella finestra "Modifica utente". */
  const [edit, setEdit] = useState<StaffUser | null>(null);

  const run = async (key: string, req: Parameters<typeof staffAdmin>[0], who?: string) => {
    setBusy(key); setErr(null);
    const r = await staffAdmin(req);
    setBusy(null);
    if (r.error) { setErr(r.error); return false; }
    if (r.users) setUsers(r.users);
    if (r.password && who) setSecret({ who, password: r.password });
    return true;
  };
  useEffect(() => { void run('list', { action: 'list' }); }, []);

  const newPassword = async (u: StaffUser) => {
    setRowPw(null); setRowMail(null); setCopied(false);
    setBusy(`pw-${u.user_id}`); setErr(null);
    const r = await staffAdmin({ action: 'resetPassword', userId: u.user_id, redirectTo: window.location.origin + window.location.pathname });
    setBusy(null);
    if (r.error) { setErr(r.error); return; }
    if (r.users) setUsers(r.users);
    if (r.password && superuser) setRowPw({ userId: u.user_id, password: r.password });
    else if (r.emailSent) setRowMail({ userId: u.user_id, email: r.emailSent });
  };
  const copy = async (pw: string) => {
    try { await navigator.clipboard.writeText(pw); setCopied(true); } catch { setCopied(false); }
  };

  const live = useLiveCheck(form.email, form.username);
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (live.blocked) return;
    const ok = await run('create', { action: 'create', ...form }, `${form.name} (${form.email})`);
    if (ok) setForm({ name: '', username: '', email: '', role: 'teacher' });
  };

  return (
    <>
      {secret && (
        <div className="card sun" role="status">
          <strong>Password provvisoria per {secret.who}</strong>
          <div style={{ fontFamily: 'monospace', fontSize: 20, letterSpacing: 1 }}>{secret.password}</div>
          <div className="muted">Comunicala alla persona: al primo accesso dovrà sceglierne una sua, senza la quale non entra. Non verrà mostrata di nuovo.</div>
          <div><button className="btn outline" onClick={() => setSecret(null)}>Fatto</button></div>
        </div>
      )}
      {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}

      <div className="card">
        <h2>Personale</h2>
        {!users ? <div className="muted">{busy === 'list' || !err ? 'Caricamento…' : 'Elenco non disponibile.'} {!busy && err && <button className="btn ghost" onClick={() => void run('list', { action: 'list' })}>Riprova</button>}</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left' }}><th>Nome</th><th>Nome utente</th><th>Email</th><th>Ruolo</th><th>Stato</th><th /></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const me = u.user_id === myId;
                  /** Il superuser lo modifica solo lui stesso (e ruolo/stato mai): lo impone anche il server. */
                  const su = !!u.is_superuser;
                  const locked = su && !me;
                  const row = (
                    <tr style={{ borderTop: '1px solid var(--line)', opacity: u.active ? 1 : 0.6 }}>
                      <td style={{ padding: '10px 8px 10px 0' }}><strong>{u.name || '—'}</strong>{me && <span className="muted"> (tu)</span>}{su && <span className="badge navy-soft" style={{ marginLeft: 6 }}>Superuser</span>}</td>
                      <td style={{ padding: '10px 8px' }}>{u.username ?? <span className="muted">—</span>}</td>
                      <td style={{ padding: '10px 8px', wordBreak: 'break-all' }}>{u.email}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <select className="input" style={{ minHeight: 40, width: 'auto' }} value={u.role} disabled={!!busy || !u.active || su || me}
                          title={me ? 'Il tuo ruolo lo può cambiare solo un altro Amministratore' : undefined}
                          aria-label={`Ruolo di ${u.name}`}
                          onChange={(e) => void run(`role-${u.user_id}`, { action: 'update', userId: u.user_id, role: e.target.value as StaffRole })}>
                          <option value="admin">{STAFF_ROLE_LABEL.admin}</option>
                          <option value="teacher">{STAFF_ROLE_LABEL.teacher}</option>
                        </select>
                      </td>
                      <td style={{ padding: '10px 8px' }}><span className={`badge ${u.active ? 'ok' : 'bad'}`}>{u.active ? 'Attivo' : 'Disattivato'}</span>
                        {u.active && u.must_change_password && <div className="small muted" style={{ marginTop: 4 }}>Password provvisoria da cambiare</div>}</td>
                      <td style={{ padding: '10px 0 10px 8px' }}>
                        <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                          <button className="btn outline" disabled={!!busy || locked} onClick={() => setEdit(u)}>
                            Modifica
                          </button>
                          <button className="btn ghost" disabled={!!busy || !u.active || locked}
                            title={superuser ? 'Genera una password provvisoria e la mostra qui' : 'Manda alla persona un’email per scegliere una nuova password'}
                            onClick={() => void newPassword(u)}>
                            {busy === `pw-${u.user_id}` ? 'Genero…' : 'Nuova password'}
                          </button>
                          {!me && !su && (
                            <button className={`btn ${u.active ? 'warn' : 'ok'}`} disabled={!!busy}
                              onClick={() => void run(`act-${u.user_id}`, { action: 'setActive', userId: u.user_id, active: !u.active })}>
                              {u.active ? 'Disattiva' : 'Riattiva'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                  const pwRow = rowPw?.userId === u.user_id ? rowPw : null;
                  const mailRow = rowMail?.userId === u.user_id ? rowMail : null;
                  return (
                    <Fragment key={u.user_id}>
                      {row}
                      {pwRow && (
                        <tr>
                          <td colSpan={6} style={{ padding: '0 0 12px' }}>
                            <div className="card sun" role="status" style={{ margin: 0 }}>
                              <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                                <strong>Password provvisoria di {u.name || u.email}:</strong>
                                <span style={{ fontFamily: 'monospace', fontSize: 20, letterSpacing: 1, userSelect: 'all' }}>{pwRow.password}</span>
                                <button className="btn outline" onClick={() => void copy(pwRow.password)}>{copied ? 'Copiata ✓' : 'Copia'}</button>
                                <button className="btn ghost" onClick={() => { setRowPw(null); setCopied(false); }}>Nascondi</button>
                              </div>
                              <div className="muted small">Comunicala alla persona: al primo accesso dovrà sceglierne una sua. Non viene salvata da nessuna parte e non si potrà rivedere: se la perdi, generane un’altra.</div>
                            </div>
                          </td>
                        </tr>
                      )}
                      {mailRow && (
                        <tr>
                          <td colSpan={6} style={{ padding: '0 0 12px' }}>
                            <div className="card" role="status" style={{ margin: 0 }}>
                              <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                                <span>Abbiamo mandato a <strong>{mailRow.email}</strong> l’email per scegliere una nuova password.</span>
                                <button className="btn ghost" onClick={() => setRowMail(null)}>Ok</button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="muted small">Un utente disattivato non può più accedere, ma resta nell’elenco e si può riattivare.</div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Modifica utente" labelledBy="modifica-utente">
        {edit && (
          <EditUser user={edit} me={edit.user_id === myId} busy={busy === 'edit'}
            onCancel={() => setEdit(null)}
            onSave={async (patch) => {
              if (Object.keys(patch).length === 0) { setEdit(null); return; }
              if (await run('edit', { action: 'update', userId: edit.user_id, ...patch })) setEdit(null);
            }} />
        )}
      </Modal>

      <form className="card" onSubmit={create}>
        <h2>Nuovo utente</h2>
        <div className="row wrap" style={{ alignItems: 'flex-start' }}>
          <label style={{ flex: '1 1 200px' }}>Nome e cognome
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </label>
          <label style={{ flex: '1 1 160px' }}>Nome utente (facoltativo)
            <input className="input" value={form.username} autoCapitalize="none" spellCheck={false} placeholder="es. mrossi"
              aria-invalid={live.userCheck.state === 'taken'}
              onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
            <CheckHint c={live.userCheck} okText="Nome utente libero" />
          </label>
          <label style={{ flex: '1 1 240px' }}>Email
            <input className="input" type="email" value={form.email} aria-invalid={live.emailCheck.state === 'taken'}
              onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <CheckHint c={live.emailCheck} okText="Email libera" />
          </label>
          <label style={{ flex: '0 1 180px' }}>Ruolo
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>
              <option value="teacher">{STAFF_ROLE_LABEL.teacher}</option>
              <option value="admin">{STAFF_ROLE_LABEL.admin}</option>
            </select>
          </label>
          <div style={{ flex: '0 0 auto' }}>
            <span aria-hidden="true" style={{ display: 'block', visibility: 'hidden' }}>&nbsp;</span>
            <button className="btn primary" disabled={!!busy || live.blocked}>{busy === 'create' ? 'Creo…' : 'Crea utente'}</button>
          </div>
        </div>
        <div className="muted small">Viene generata una password provvisoria da comunicare alla persona, che la cambia obbligatoriamente al primo accesso. Si accede con l’email o con il nome utente.</div>
      </form>
    </>
  );
}

type UserPatch = { name?: string; username?: string; email?: string; role?: StaffRole };

/**
 * Modifica di nome, nome utente, email e ruolo. Si mandano al server solo i campi cambiati:
 * il server ricontrolla tutto (solo Amministratori, superuser intoccabile dagli altri,
 * niente cambio del proprio ruolo, almeno un Amministratore attivo).
 */
function EditUser({ user, me, busy, onSave, onCancel }: {
  user: StaffUser; me: boolean; busy: boolean;
  onSave: (patch: UserPatch) => void; onCancel: () => void;
}) {
  const [f, setF] = useState({ name: user.name, username: user.username ?? '', email: user.email ?? '', role: user.role });
  const roleLocked = me || !!user.is_superuser || !user.active;
  const live = useLiveCheck(f.email, f.username, {
    userId: user.user_id,
    skipEmail: f.email.trim().toLowerCase() === (user.email ?? '').toLowerCase(),
    skipUsername: f.username.trim().toLowerCase() === (user.username ?? '')
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (live.blocked) return;
    const patch: UserPatch = {};
    if (f.name.trim() !== user.name) patch.name = f.name.trim();
    if (f.username.trim().toLowerCase() !== (user.username ?? '')) patch.username = f.username.trim().toLowerCase();
    if (f.email.trim().toLowerCase() !== (user.email ?? '').toLowerCase()) patch.email = f.email.trim().toLowerCase();
    if (!roleLocked && f.role !== user.role) patch.role = f.role;
    onSave(patch);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label>Nome e cognome
        <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
      </label>
      <label>Nome utente (facoltativo)
        <input className="input" value={f.username} autoCapitalize="none" spellCheck={false} placeholder="es. mrossi"
          aria-invalid={live.userCheck.state === 'taken'}
          onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} />
        <CheckHint c={live.userCheck} okText="Nome utente libero" />
      </label>
      <label>Email
        <input className="input" type="email" value={f.email} aria-invalid={live.emailCheck.state === 'taken'}
          onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <CheckHint c={live.emailCheck} okText="Email libera" />
      </label>
      <label>Ruolo
        <select className="input" value={f.role} disabled={roleLocked} onChange={(e) => setF({ ...f, role: e.target.value as StaffRole })}>
          <option value="admin">{STAFF_ROLE_LABEL.admin}</option>
          <option value="teacher">{STAFF_ROLE_LABEL.teacher}</option>
        </select>
      </label>
      {roleLocked && (
        <div className="muted small">
          {user.is_superuser ? 'Il ruolo del superuser non si cambia.'
            : me ? 'Il tuo ruolo lo può cambiare solo un altro Amministratore.'
              : 'Riattiva l’utente per cambiargli il ruolo.'}
        </div>
      )}
      <div className="muted small">La nuova email vale subito per l’accesso: la password resta la stessa.</div>
      <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Annulla</button>
        <button className="btn primary" disabled={busy || live.blocked}>{busy ? 'Salvo…' : 'Salva'}</button>
      </div>
    </form>
  );
}
