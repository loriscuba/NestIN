import { useEffect, useState } from 'react';

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let deferred: InstallEvent | null = null;
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; subs.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });
}

const standalone = () =>
  typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);
const isIos = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

/** Nel menu del telefono: installa il gestionale come app (Android/Chrome) o spiega come fare su iPhone. */
export function InstallApp() {
  const [, tick] = useState(0);
  const [iosHelp, setIosHelp] = useState(false);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  if (standalone()) return null;
  if (deferred) {
    return (
      <button type="button" className="btn outline" onClick={async () => { const d = deferred!; await d.prompt(); await d.userChoice; deferred = null; tick((n) => n + 1); }}>
        Installa NestIN sul telefono
      </button>
    );
  }
  if (!isIos()) return null;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button type="button" className="btn outline" onClick={() => setIosHelp((v) => !v)} aria-expanded={iosHelp}>Installa NestIN su iPhone</button>
      {iosHelp && <div className="muted small">In Safari tocca Condividi (il quadrato con la freccia), poi “Aggiungi alla schermata Home”.</div>}
    </div>
  );
}
