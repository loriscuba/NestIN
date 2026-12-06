import { useEffect, useState } from 'react';
import { isIos, isStandalone } from './push';

/**
 * Installazione di NestApp sul telefono (app web: si aggiunge alla schermata Home).
 *
 * - Già installata: l'app è aperta dall'icona (display-mode standalone), oppure Chrome su Android
 *   la trova tra le app installate (getInstalledRelatedApps, vedi related_applications nel manifest).
 * - Android/Chrome: il browser manda l'evento beforeinstallprompt; lo teniamo da parte e lo usiamo
 *   per il pulsante "Installa". Va ascoltato subito, prima che React parta (import in main.tsx).
 * - iPhone: niente pulsante, si fa a mano da Safari (Condividi → Aggiungi alla schermata Home).
 * Nel browser non si salva niente: lo stato vive solo in memoria.
 */
type BipEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: BipEvent | null = null;
let justInstalled = false;
let relatedInstalled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // niente banner automatico del browser: lo proponiamo noi al momento giusto
    deferred = e as BipEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => { justInstalled = true; deferred = null; emit(); });
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav.getInstalledRelatedApps?.().then((apps) => { if (apps.length) { relatedInstalled = true; emit(); } }).catch(() => {});
}

export type Platform =
  | 'ios-safari'  // iPhone/iPad in Safari: si installa da Condividi
  | 'ios-other'   // iPhone con Chrome/Firefox/altre app: meglio aprire in Safari
  | 'android'
  | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (isIos()) return /CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBAN|FBAV/.test(ua) ? 'ios-other' : 'ios-safari';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Versione di Safari su iPhone (26, 18…). Da iOS 26 lo user agent riporta sempre "OS 18_6",
 * quindi si guarda "Version/xx", che invece è quella vera. null se non si capisce.
 */
export function iosSafariMajor(): number | null {
  const m = navigator.userAgent.match(/Version\/(\d+)/);
  return m ? Number(m[1]) : null;
}

/** iPhone nel browser (non dall'icona): le barre di Safari coprono il fondo della pagina. */
export const iosInBrowser = (): boolean => isIos() && !isStandalone();

export type InstallState = {
  /** Aperta dall'icona sulla schermata Home. */
  standalone: boolean;
  /** Installata (aperta da lì, appena installata o trovata da Chrome tra le app). */
  installed: boolean;
  /** true se il browser offre il pulsante "Installa" (Android/Chrome, Edge). */
  canPrompt: boolean;
  platform: Platform;
  /** Mostra la finestra del browser per installare. Restituisce true se il genitore ha accettato. */
  prompt: () => Promise<boolean>;
};

export function useInstall(): InstallState {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    const mq = window.matchMedia?.('(display-mode: standalone)');
    mq?.addEventListener?.('change', l);
    return () => { listeners.delete(l); mq?.removeEventListener?.('change', l); };
  }, []);
  const standalone = isStandalone();
  return {
    standalone,
    installed: standalone || justInstalled || relatedInstalled,
    canPrompt: !!deferred,
    platform: platform(),
    prompt: async () => {
      if (!deferred) return false;
      const ev = deferred;
      deferred = null;
      emit();
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      return outcome === 'accepted';
    }
  };
}

/** Apre la guida all'installazione da qualunque punto dell'app. */
export const openInstallGuide = () => window.dispatchEvent(new Event('nestapp:install'));
