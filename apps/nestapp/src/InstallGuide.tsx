import { useEffect, useState } from 'react';
import { openInstallGuide, useInstall, type Platform } from './install';

type Tab = 'android' | 'iphone';
const tabOf = (p: Platform): Tab => (p === 'ios-safari' || p === 'ios-other' ? 'iphone' : 'android');

/** Icona "Condividi" di Safari (quadrato con freccia in su), per riconoscerla al volo. */
const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-label="Condividi" style={{ verticalAlign: '-3px' }}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const Dots = () => <b aria-label="menu con tre puntini" style={{ letterSpacing: 1 }}>⋮</b>;

/**
 * Guida passo passo per Android e iPhone. Si apre sulla scheda del telefono in uso,
 * ma si può guardare anche l'altra (es. per aiutare l'altro genitore).
 */
export function InstallSteps({ onDone }: { onDone?: () => void }) {
  const inst = useInstall();
  const [tab, setTab] = useState<Tab>(tabOf(inst.platform));
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = window.location.href.split('#')[0];

  if (inst.installed) {
    return (
      <div className="badge ok" role="status" style={{ whiteSpace: 'normal' }}>
        {inst.standalone ? 'NestApp è installata e la state usando dall’icona: tutto a posto.' : 'NestApp è installata su questo telefono: apritela dall’icona sulla schermata Home.'}
      </div>
    );
  }

  const install = async () => {
    const ok = await inst.prompt();
    setMsg(ok ? 'Fatto! Trovate NestApp tra le app del telefono.' : 'Installazione annullata. Potete riprovare quando volete.');
    if (ok) setTimeout(() => onDone?.(), 1600);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <div className="install-guide">
      <div className="seg" role="tablist" aria-label="Tipo di telefono">
        <button role="tab" aria-selected={tab === 'android'} className={tab === 'android' ? 'on' : ''} onClick={() => setTab('android')}>Android</button>
        <button role="tab" aria-selected={tab === 'iphone'} className={tab === 'iphone' ? 'on' : ''} onClick={() => setTab('iphone')}>iPhone</button>
      </div>

      {tab === 'android' ? (
        <>
          {inst.canPrompt && (
            <button className="pbtn primary" onClick={install}>📲 Installa NestApp</button>
          )}
          {inst.canPrompt && <div className="small muted" style={{ textAlign: 'center' }}>Se il pulsante non funziona, ecco come fare a mano:</div>}
          <ol className="steps">
            <li>Aprite questa pagina con <b>Chrome</b>.</li>
            <li>Toccate il menu <Dots /> in alto a destra.</li>
            <li>Scegliete <b>Installa app</b> (oppure <b>Aggiungi a schermata Home</b>) e confermate.</li>
            <li>Da ora aprite NestApp dall’icona col pinguino.</li>
          </ol>
          <div className="small muted">Con Samsung Internet: menu ≡ in basso, poi <b>Aggiungi pagina a</b> → <b>Schermata Home</b>.</div>
        </>
      ) : (
        <>
          {inst.platform === 'ios-other' && (
            <div className="badge warn" style={{ whiteSpace: 'normal' }}>
              State usando un’altra app per navigare: su iPhone conviene aprire NestApp con <b>Safari</b>.
            </div>
          )}
          <ol className="steps">
            <li>Aprite questa pagina con <b>Safari</b>.</li>
            <li>Toccate <b>Condividi</b> <ShareIcon /> nella barra in basso (su iPad in alto).</li>
            <li>Scorrete e scegliete <b>Aggiungi alla schermata Home</b> (se non c’è, toccate prima <b>Altro</b>).</li>
            <li>Toccate <b>Aggiungi</b> in alto a destra.</li>
            <li>Aprite NestApp dall’icona col pinguino: solo così arrivano le notifiche. La prima volta vi chiederà di nuovo il codice famiglia.</li>
          </ol>
          {inst.platform === 'ios-other' && (
            <button className="pbtn outline" onClick={copy}>{copied ? 'Indirizzo copiato: incollatelo in Safari' : 'Copia l’indirizzo da aprire in Safari'}</button>
          )}
        </>
      )}
      {inst.platform === 'desktop' && (
        <div className="small muted">State usando un computer: aprite <b>{url.replace(/^https?:\/\//, '')}</b> dal telefono.</div>
      )}
      {msg && <div className="badge ok" role="status" style={{ whiteSpace: 'normal' }}>{msg}</div>}
    </div>
  );
}

/** Finestra dal basso con la guida all'installazione; si apre con openInstallGuide(). */
export function InstallSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('nestapp:install', on);
    return () => window.removeEventListener('nestapp:install', on);
  }, []);
  if (!open) return null;
  const close = () => setOpen(false);
  return (
    <div className="sheet-back" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet" style={{ maxHeight: '92%', overflowY: 'auto' }}>
        <div style={{ fontSize: 34 }} aria-hidden>📲</div>
        <h2 id="install-title">Mettete NestApp sul telefono</h2>
        <div className="small muted">Un’icona sulla schermata Home, come un’app normale: si apre al volo, resta collegata e riceve i promemoria.</div>
        <InstallSteps onDone={close} />
        <button className="pbtn outline" onClick={close}>Chiudi</button>
      </div>
    </div>
  );
}

/**
 * Invito compatto a installare l'app (accesso, colloqui). Non compare se è già installata.
 * Su Android con il pulsante del browser disponibile installa subito, altrimenti apre la guida.
 */
export function InstallCard({ onLater }: { onLater?: () => void }) {
  const inst = useInstall();
  if (inst.installed) return null;
  const go = async () => {
    if (inst.canPrompt) { if (await inst.prompt()) return; }
    openInstallGuide();
  };
  return (
    <div className="pcard install-card">
      <span style={{ fontSize: 26 }} aria-hidden>📲</span>
      <div style={{ flex: '1 1 auto', minWidth: 0 }}>
        <b>Installate NestApp sul telefono</b>
        <div className="small muted">
          {inst.platform === 'ios-safari' || inst.platform === 'ios-other'
            ? 'Su iPhone serve anche per ricevere le notifiche.'
            : 'Si apre dall’icona, come un’app normale.'}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <button className="pbtn primary small-btn" onClick={go}>{inst.canPrompt ? 'Installa' : 'Come si fa'}</button>
          {onLater && <button className="pbtn outline small-btn" onClick={onLater}>Non ora</button>}
        </div>
      </div>
    </div>
  );
}
