import { useEffect, useState } from 'react';
import { iosSafariMajor, openInstallGuide, useInstall, type Platform } from './install';

type Tab = 'android' | 'iphone';
const tabOf = (p: Platform): Tab => (p === 'ios-safari' || p === 'ios-other' ? 'iphone' : 'android');

/** Icona "Condividi" di Safari (quadrato con freccia in su), per riconoscerla al volo. */
const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-label="Condividi" style={{ verticalAlign: '-3px' }}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
/** Pulsanti di Safari disegnati come li vede il genitore. */
const Key = ({ children, label }: { children: React.ReactNode; label: string }) => (
  <span className="ios-key" role="img" aria-label={label}>{children}</span>
);
const MoreKey = () => <Key label="tre puntini">•••</Key>;
const MenuKey = () => <Key label="tre righe">☰</Key>;
const ShareKey = () => <Key label="Condividi"><ShareIcon /></Key>;
const AddKey = () => (
  <Key label="Aggiungi alla schermata Home">
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="#1d1d1f" strokeWidth="1.8" /><path d="M12 8.5v7M8.5 12h7" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" /></svg>
  </Key>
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
        <IosSteps other={inst.platform === 'ios-other'} copied={copied} onCopy={copy} />
      )}
      {inst.platform === 'desktop' && (
        <div className="small muted">State usando un computer: aprite <b>{url.replace(/^https?:\/\//, '')}</b> dal telefono.</div>
      )}
      {msg && <div className="badge ok" role="status" style={{ whiteSpace: 'normal' }}>{msg}</div>}
    </div>
  );
}

/**
 * Passi per iPhone. Safari 26 (iOS 26) nasconde Condividi nel menu •••; prima stava nella barra.
 * Se il genitore è già in Safari il passo "aprite con Safari" non serve.
 */
function IosSteps({ other, copied, onCopy }: { other: boolean; copied: boolean; onCopy: () => void }) {
  if (other) {
    return (
      <>
        <div className="badge warn" style={{ whiteSpace: 'normal' }}>Su iPhone NestApp si installa da <b>Safari</b>.</div>
        <ol className="steps">
          <li>Copiate l’indirizzo con il pulsante qui sotto.</li>
          <li>Aprite <b>Safari</b>, incollatelo nella barra e aprite la pagina.</li>
          <li>Toccate <b>Installate NestApp</b> e seguite i passi.</li>
        </ol>
        <button className="pbtn primary" onClick={onCopy}>{copied ? 'Copiato! Ora apritelo in Safari' : 'Copia l’indirizzo'}</button>
      </>
    );
  }
  const v = iosSafariMajor();
  const old = v !== null && v < 26;
  return (
    <ol className="ios-flow">
      {old ? (
        <li><span>Toccate <ShareKey /> <b>Condividi</b> nella barra in basso.</span></li>
      ) : (
        <li><span>Nella barra in basso toccate <MoreKey /> o <MenuKey /> (accanto all’indirizzo), poi <ShareKey /> <b>Condividi</b>.<br /><span className="muted">Se vedete già <ShareKey /> nella barra, toccate quello.</span></span></li>
      )}
      <li><span>Scorrete l’elenco verso il basso e toccate <AddKey /> <b>Aggiungi alla schermata Home</b>.</span></li>
      <li><span>{old ? '' : <>Lasciate acceso <b>Apri come app web</b> e </>}{old ? 'Toccate' : 'toccate'} <b>Aggiungi</b> in alto a destra.</span></li>
      <li><span>Aprite NestApp dall’icona col pinguino e rientrate con il codice famiglia: da lì arrivano anche le notifiche.</span></li>
    </ol>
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
      <div className="sheet sheet-scroll">
        <div className="sheet-main">
          <div className="row" style={{ gap: 12 }}>
            <img src="icon-192.png" alt="" width={48} height={48} className="app-icon" />
            <div>
              <h2 id="install-title" style={{ fontSize: 21 }}>Installate NestApp</h2>
              <div className="small muted">Un’icona sulla Home, come un’app.</div>
            </div>
          </div>
          <InstallSteps onDone={close} />
        </div>
        <div className="sheet-foot">
          <button className="pbtn outline" onClick={close}>Chiudi</button>
        </div>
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
      <img src="icon-192.png" alt="" width={40} height={40} className="app-icon" />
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
