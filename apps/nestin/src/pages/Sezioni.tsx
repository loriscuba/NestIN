import { useState } from 'react';
import { NESTAPP_SECTIONS, type VisibilityApp } from '@nestin/shared';
import { CONFIGURABLE, usePerms } from '../permissions';

interface Row { key: string; label: string; why: string; module?: string }

/**
 * Sezioni visibili: l'Amministratore mostra o nasconde le sezioni per tutti i ruoli,
 * nel gestionale NestIN e nell'app famiglie NestApp. Salvato su Supabase (section_visibility):
 * una sezione nascosta sparisce dal menu, non si apre dall'indirizzo e i suoi dati non si leggono.
 */
export function Sezioni() {
  const { visible, modules, live, setVisible } = usePerms();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (app: VisibilityApp, key: string, on: boolean) => {
    setBusy(`${app}-${key}`);
    setErr(await setVisible(app, key, on));
    setBusy(null);
  };

  const list = (app: VisibilityApp, rows: Row[]) => (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((r) => {
        const off = !!r.module && modules[r.module] === false;
        const on = visible[app][r.key] !== false;
        return (
          <label key={r.key} className={`flagchk${on && !off ? ' on' : ''}`} style={{ alignItems: 'flex-start', padding: '12px 18px', borderRadius: 16, opacity: off ? 0.55 : 1 }}>
            <input type="checkbox" checked={on} disabled={busy === `${app}-${r.key}` || off}
              onChange={(e) => void toggle(app, r.key, e.target.checked)} style={{ marginTop: 3 }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <b>{r.label} · {off ? 'modulo spento dal superuser' : on ? 'visibile' : 'nascosta'}</b>
              <span className="small" style={{ fontWeight: 400 }}>{r.why}</span>
            </span>
          </label>
        );
      })}
    </div>
  );

  const nestin: Row[] = CONFIGURABLE.map((s) => ({ key: s.key, label: s.label, why: s.why, module: s.module ? s.key : undefined }));
  const nestapp: Row[] = NESTAPP_SECTIONS.map((s) => ({ key: s.key, label: s.label, why: s.why, module: s.module }));
  const shown = (app: VisibilityApp, rows: Row[]) => rows.filter((r) => visible[app][r.key] !== false).length;

  return (
    <div className="stack">
      <div className="card">
        <h2>Cosa si vede dell’applicazione</h2>
        <div className="muted">
          Nascondi una sezione e sparisce per tutti, Amministratori compresi: non compare nel menu, non si apre
          dall’indirizzo e i suoi dati restano chiusi nel database. Mostrala di nuovo e torna come prima, con i permessi che aveva.
          Quali ruoli vedono le sezioni visibili lo decidi in Permessi.
        </div>
        {!live && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>Demo senza server: le modifiche restano solo in questa scheda e non vengono salvate.</div>}
        {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}
      </div>
      <div className="card">
        <h2>Gestionale NestIN · {shown('nestin', nestin)} di {nestin.length} visibili</h2>
        {list('nestin', nestin)}
        <div className="small muted">Utenti, Permessi e Sezioni restano sempre visibili all’Amministratore.</div>
      </div>
      <div className="card">
        <h2>App famiglie NestApp · {shown('nestapp', nestapp)} di {nestapp.length} visibili</h2>
        {list('nestapp', nestapp)}
        <div className="small muted">Se nell’app resta una sola sezione, la barra in basso non compare.</div>
      </div>
    </div>
  );
}
