import { useState } from 'react';
import { NESTAPP_SECTIONS, useNestAppSections, type NestAppSectionKey } from '@nestin/shared';
import { CONFIGURABLE, ROLE_LABEL, SECTIONS_MAP, usePerms } from '../permissions';
import type { Role } from '../store';

const ROLES: Role[] = ['segreteria', 'maestra'];

/**
 * Permessi per ruolo: l'Amministratore sceglie quali sezioni vede ciascun ruolo.
 * Si salva su Supabase e vale anche nel database (le regole RLS leggono gli stessi permessi).
 */
export function Permessi() {
  const { perms, modules, live, setPerm } = usePerms();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (role: Role, key: (typeof CONFIGURABLE)[number]['key'], on: boolean) => {
    setBusy(`${role}-${key}`);
    setErr(await setPerm(role, key, on));
    setBusy(null);
  };
  const reserved = SECTIONS_MAP.filter((s) => s.locked);
  const app = useNestAppSections();
  const toggleApp = async (key: NestAppSectionKey, on: boolean) => {
    setBusy(`app-${key}`);
    setErr(await app.setVisible(key, on));
    setBusy(null);
  };

  return (
    <div className="stack">
      <div className="card">
        <h2>Quali sezioni vede ciascun ruolo</h2>
        <div className="muted">
          Togli o aggiungi una sezione e il menu cambia subito per tutti gli utenti di quel ruolo. Vale anche per i dati:
          chi non ha una sezione non può leggerne né modificarne i dati, nemmeno dal database.
        </div>
        {!live && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>Demo senza server: le modifiche restano solo in questa scheda e non vengono salvate.</div>}
        {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left' }}>
                <th style={{ padding: '8px 8px 8px 0' }}>Sezione</th>
                {ROLES.map((r) => <th key={r} style={{ padding: 8, textAlign: 'center' }}>{ROLE_LABEL[r]}</th>)}
                <th style={{ padding: 8 }}>A cosa serve</th>
              </tr>
            </thead>
            <tbody>
              {CONFIGURABLE.map((s) => {
                const off = s.module && modules[s.key] === false;
                return (
                  <tr key={s.key} style={{ borderTop: '1px solid var(--line)', opacity: off ? 0.55 : 1 }}>
                    <td style={{ padding: '10px 8px 10px 0' }}>
                      <strong>{s.label}</strong>
                      {off && <div className="small muted">Modulo spento dal superuser</div>}
                    </td>
                    {ROLES.map((r) => (
                      <td key={r} style={{ padding: 8, textAlign: 'center' }}>
                        <input type="checkbox" style={{ width: 22, height: 22 }} checked={perms[r][s.key] === true}
                          disabled={!!busy || off} aria-label={`${s.label}: ${ROLE_LABEL[r]}`}
                          onChange={(e) => void toggle(r, s.key, e.target.checked)} />
                      </td>
                    ))}
                    <td className="muted small" style={{ padding: 8 }}>{s.why}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>App delle famiglie (NestApp)</h2>
        <div className="muted">
          Scegli quali sezioni vedono i genitori. Una sezione nascosta sparisce subito dall’app e i suoi dati non
          sono leggibili dalle famiglie, nemmeno dal database.
        </div>
        {!app.live && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>Demo senza server: le modifiche non vengono salvate.</div>}
        <div className="stack" style={{ gap: 0 }}>
          {NESTAPP_SECTIONS.map((s) => {
            const off = modules[s.module] === false;
            return (
              <label key={s.key} className="row" style={{ gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--line)', opacity: off ? 0.55 : 1, cursor: off ? 'default' : 'pointer' }}>
                <input type="checkbox" style={{ width: 22, height: 22, flex: 'none' }} checked={app.visible[s.key] === true && !off}
                  disabled={!!busy || off} onChange={(e) => void toggleApp(s.key, e.target.checked)} />
                <span>
                  <strong>{s.label}</strong>
                  <span className="muted small"> · {off ? 'Modulo spento dal superuser' : s.why}</span>
                </span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="card">
        <h2>Sezioni riservate</h2>
        {reserved.map((s) => (
          <div key={s.key}><strong>{s.label}</strong> · <span className="muted">{s.why}</span></div>
        ))}
        <div className="muted small">Le famiglie accedono separatamente da NestApp e vedono solo i propri figli.</div>
      </div>
    </div>
  );
}
