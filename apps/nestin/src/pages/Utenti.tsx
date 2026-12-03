import { useEffect, useState, type FormEvent } from 'react';
import { STAFF_ROLE_LABEL, cloudConfigured, staffAdmin, useCloud, type StaffRole, type StaffUser } from '@nestin/shared';
import { ROLE_LABEL, SECTIONS_MAP } from '../permissions';

/** Gestione utenti del personale: solo per l'Amministratore collegato. */
export function Utenti() {
  const cloud = useCloud();
  const admin = cloud.role === 'staff' && cloud.staffRole === 'admin';
  return (
    <div className="stack">
      {admin ? <UserAdmin myId={cloud.userId!} /> : (
        <div className="card sun">
          <strong>Accedi come Amministratore per gestire gli utenti</strong>
          <div className="muted">
            {cloudConfigured
              ? 'Usa il pulsante ☁ Accedi in alto. Gli account e i ruoli sono salvati su Supabase.'
              : 'Il collegamento a Supabase non è configurato in questa versione.'}
          </div>
        </div>
      )}
      <PermissionMap />
    </div>
  );
}

function UserAdmin({ myId }: { myId: string }) {
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** Password provvisoria appena generata, da comunicare alla persona. */
  const [secret, setSecret] = useState<{ who: string; password: string } | null>(null);
  const [form, setForm] = useState({ name: '', username: '', email: '', role: 'teacher' as StaffRole });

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

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run('create', { action: 'create', ...form }, `${form.name} (${form.email})`);
    if (ok) setForm({ name: '', username: '', email: '', role: 'teacher' });
  };

  return (
    <>
      {secret && (
        <div className="card sun" role="status">
          <strong>Password provvisoria per {secret.who}</strong>
          <div style={{ fontFamily: 'monospace', fontSize: 20, letterSpacing: 1 }}>{secret.password}</div>
          <div className="muted">Comunicala alla persona: dopo il primo accesso può cambiarla da ☁ → Cambia password. Non verrà mostrata di nuovo.</div>
          <div><button className="btn outline" onClick={() => setSecret(null)}>Fatto</button></div>
        </div>
      )}
      {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}

      <div className="card">
        <h2>Personale</h2>
        {!users ? <div className="muted">Caricamento…</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left' }}><th>Nome</th><th>Nome utente</th><th>Email</th><th>Ruolo</th><th>Stato</th><th /></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const me = u.user_id === myId;
                  return (
                    <tr key={u.user_id} style={{ borderTop: '1px solid var(--line)', opacity: u.active ? 1 : 0.6 }}>
                      <td style={{ padding: '10px 8px 10px 0' }}><strong>{u.name || '—'}</strong>{me && <span className="muted"> (tu)</span>}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <button className="btn ghost" disabled={!!busy} title="Cambia nome utente"
                          onClick={() => {
                            const v = window.prompt(`Nome utente di ${u.name} (vuoto per toglierlo)`, u.username ?? '');
                            if (v !== null) void run(`user-${u.user_id}`, { action: 'update', userId: u.user_id, username: v });
                          }}>
                          {u.username ?? '—'}
                        </button>
                      </td>
                      <td style={{ padding: '10px 8px', wordBreak: 'break-all' }}>{u.email}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <select className="input" style={{ minHeight: 40, width: 'auto' }} value={u.role} disabled={!!busy || !u.active}
                          aria-label={`Ruolo di ${u.name}`}
                          onChange={(e) => void run(`role-${u.user_id}`, { action: 'update', userId: u.user_id, role: e.target.value as StaffRole })}>
                          <option value="admin">{STAFF_ROLE_LABEL.admin}</option>
                          <option value="teacher">{STAFF_ROLE_LABEL.teacher}</option>
                        </select>
                      </td>
                      <td style={{ padding: '10px 8px' }}><span className={`badge ${u.active ? 'ok' : 'bad'}`}>{u.active ? 'Attivo' : 'Disattivato'}</span></td>
                      <td style={{ padding: '10px 0 10px 8px' }}>
                        <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                          <button className="btn ghost" disabled={!!busy || !u.active}
                            onClick={() => void run(`pw-${u.user_id}`, { action: 'resetPassword', userId: u.user_id }, `${u.name} (${u.email})`)}>
                            Nuova password
                          </button>
                          {!me && (
                            <button className={`btn ${u.active ? 'warn' : 'ok'}`} disabled={!!busy}
                              onClick={() => void run(`act-${u.user_id}`, { action: 'setActive', userId: u.user_id, active: !u.active })}>
                              {u.active ? 'Disattiva' : 'Riattiva'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="muted small">Un utente disattivato non può più accedere, ma resta nell’elenco e si può riattivare.</div>
      </div>

      <form className="card" onSubmit={create}>
        <h2>Nuovo utente</h2>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <label style={{ flex: '1 1 200px' }}>Nome e cognome
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </label>
          <label style={{ flex: '1 1 160px' }}>Nome utente (facoltativo)
            <input className="input" value={form.username} autoCapitalize="none" spellCheck={false} placeholder="es. mrossi"
              onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
          </label>
          <label style={{ flex: '1 1 240px' }}>Email
            <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </label>
          <label style={{ flex: '0 1 180px' }}>Ruolo
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>
              <option value="teacher">{STAFF_ROLE_LABEL.teacher}</option>
              <option value="admin">{STAFF_ROLE_LABEL.admin}</option>
            </select>
          </label>
          <button className="btn primary" disabled={!!busy}>{busy === 'create' ? 'Creo…' : 'Crea utente'}</button>
        </div>
        <div className="muted small">Viene generata una password provvisoria da comunicare alla persona. Si accede con l’email o con il nome utente.</div>
      </form>
    </>
  );
}

function PermissionMap() {
  return (
    <div className="card">
      <h2>Chi vede cosa</h2>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left' }}><th>Sezione</th><th>{ROLE_LABEL.segreteria}</th><th>{ROLE_LABEL.maestra}</th><th>Perché</th></tr>
          </thead>
          <tbody>
            {SECTIONS_MAP.map((s) => (
              <tr key={s.path} style={{ borderTop: '1px solid var(--line)' }}>
                <td style={{ padding: '8px 8px 8px 0' }}><strong>{s.label}</strong></td>
                <td style={{ padding: 8 }}>{s.roles.includes('segreteria') ? '✓' : '—'}</td>
                <td style={{ padding: 8 }}>{s.roles.includes('maestra') ? '✓' : '—'}</td>
                <td className="muted" style={{ padding: 8 }}>{s.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="muted small">Le famiglie accedono separatamente da NestApp e vedono solo i propri figli e le proprie fatture.</div>
    </div>
  );
}
