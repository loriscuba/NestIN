import { InstallSteps, openInstallGuide, useInstall, detectDevice, type DeviceInfo } from '@nestin/shared';
import { useEffect, useState } from 'react';

export { InstallSteps };

/** Finestra dal basso con la guida all'installazione; si apre con openInstallGuide(). */
export function InstallSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('app:install', on);
    return () => window.removeEventListener('app:install', on);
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

/** Una riga sotto "Installate NestApp" adatta al telefono e al browser. */
function cardHint(d: DeviceInfo): string {
  if (d.browser === 'inapp') return d.device === 'android' ? 'Aprite la pagina in Chrome: vi spieghiamo come.' : 'Aprite la pagina in Safari: vi spieghiamo come.';
  if (d.device === 'desktop') return 'Inquadrate il QR code con il telefono.';
  if (d.device === 'iphone' || d.device === 'ipad') return 'Su iPhone serve anche per ricevere le notifiche.';
  return 'Si apre dall’icona, come un’app normale.';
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
        <div className="small muted">{cardHint(detectDevice())}</div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <button className="pbtn primary small-btn" onClick={go}>{inst.canPrompt ? 'Installa' : 'Come si fa'}</button>
          {onLater && <button className="pbtn outline small-btn" onClick={onLater}>Non ora</button>}
        </div>
      </div>
    </div>
  );
}
