import { useState } from 'react';
import { NESTAPP_SECTIONS, type VisibilityApp } from '@nestin/shared';
import { CONFIGURABLE, MODULES, usePerms, type SectionKey } from '../permissions';

interface Row { key: string; label: string; why: string; module?: string }

/**
 * Moduli dell'applicazione, in un'unica pagina (prima erano due: Sezioni e Moduli).
 *
 * - L'Amministratore mostra o nasconde ogni parte dell'app per tutti i ruoli, nel gestionale NestIN
 *   e nell'app famiglie NestApp (tabella section_visibility): nascosta = niente menu, niente indirizzo, niente dati.
 * - Il superuser, in più, accende o spegne i moduli (tabella app_modules): un modulo spento sparisce
 *   per tutti, Amministratori compresi, e l'Amministratore non può riaccenderlo.
 * - Quali ruoli vedono le parti visibili si sceglie in Permessi.
 */
export function Moduli() {
  const { visible, modules, live, superuser, setVisible, setModule } = usePerms();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, fn: () => Promise<string | null>) => {
    setBusy(id);
    setErr(await fn());
    setBusy(null);
  };
  const isModule = (key: string) => MODULES.some((m) => m.key === key);

  const list = (app: VisibilityApp, rows: Row[]) => (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((r) => {
        const off = !!r.module && modules[r.module] === false;
        const on = visible[app][r.key] !== false;
        /** Il superuser accende/spegne il modulo dalla riga del gestionale (in NestApp si vede solo l'effetto). */
        const canSwitch = superuser && app === 'nestin' && !!r.module && isModule(r.module);
        const state = off ? 'modulo spento' : on ? 'visibile' : 'nascosto';
        return (
          <div key={r.key} className="row" style={{ gap: 8, alignItems: 'stretch', flexWrap: 'wrap' }}>
            <label className={`flagchk${on && !off ? ' on' : ''}`}
              style={{ flex: '1 1 320px', alignItems: 'flex-start', padding: '12px 18px', borderRadius: 16, opacity: off ? 0.55 : 1 }}>
              <input type="checkbox" checked={on && !off} disabled={busy === `${app}-${r.key}` || off}
                onChange={(e) => void run(`${app}-${r.key}`, () => setVisible(app, r.key, e.target.checked))} style={{ marginTop: 3 }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b>{r.label} · {state}</b>
                <span className="small" style={{ fontWeight: 400 }}>
                  {off && !superuser ? 'Spento dal superuser: per ora non si può mostrare. ' : ''}{r.why}
                </span>
              </span>
            </label>
            {canSwitch && (
              <label className={`flagchk${!off ? ' on' : ''}`} style={{ borderRadius: 16, fontWeight: 600 }}
                title="Solo il superuser: un modulo spento sparisce per tutti, anche per gli Amministratori.">
                <input type="checkbox" checked={!off} disabled={busy === `mod-${r.module}`}
                  onChange={(e) => void run(`mod-${r.module}`, () => setModule(r.module as SectionKey, e.target.checked))} />
                Modulo acceso
              </label>
            )}
          </div>
        );
      })}
    </div>
  );

  const nestin: Row[] = CONFIGURABLE.map((s) => ({ key: s.key, label: s.label, why: s.why, module: s.module ? s.key : undefined }));
  const nestapp: Row[] = NESTAPP_SECTIONS.map((s) => ({ key: s.key, label: s.label, why: s.why, module: s.module }));
  const shown = (app: VisibilityApp, rows: Row[]) =>
    rows.filter((r) => visible[app][r.key] !== false && !(r.module && modules[r.module] === false)).length;

  return (
    <div className="stack">
      <div className="card">
        <h2>Cosa si vede dell’applicazione</h2>
        <div className="muted">
          Togli la spunta a un modulo e sparisce per tutti, Amministratori compresi: non compare nel menu, non si apre
          dall’indirizzo e i suoi dati restano chiusi nel database. Rimettila e torna come prima, con i permessi che aveva.
          Quali ruoli vedono i moduli attivi lo decidi in Permessi.
        </div>
        {superuser && (
          <div className="small muted">
            Come superuser hai anche l’interruttore <b>Modulo acceso</b>: un modulo spento non si può riattivare
            nemmeno dall’Amministratore.
          </div>
        )}
        {!live && <div className="badge warn" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>Demo senza server: le modifiche restano solo in questa scheda e non vengono salvate.</div>}
        {err && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{err}</div>}
      </div>
      <div className="card">
        <h2>Gestionale NestIN · {shown('nestin', nestin)} di {nestin.length} attivi</h2>
        {list('nestin', nestin)}
        <div className="small muted">Utenti, Permessi e Moduli restano sempre disponibili all’Amministratore.</div>
      </div>
      <div className="card">
        <h2>App famiglie NestApp · {shown('nestapp', nestapp)} di {nestapp.length} attivi</h2>
        {list('nestapp', nestapp)}
        <div className="small muted">Se nell’app resta una sola sezione, la barra in basso non compare.</div>
      </div>
    </div>
  );
}
