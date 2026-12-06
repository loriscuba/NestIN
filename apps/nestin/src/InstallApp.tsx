import { useState } from 'react';
import { useInstall } from '@nestin/shared';
import { openNotifySettings } from './Notifications';

/**
 * Nel menu del telefono: installa il gestionale come app (Android/Chrome, un tocco)
 * oppure apre la guida su misura per il telefono (la stessa di NestApp), insieme alle notifiche.
 */
export function InstallApp() {
  const inst = useInstall();
  const [msg, setMsg] = useState<string | null>(null);
  if (inst.installed) return null;
  const go = async () => {
    if (inst.canPrompt) { setMsg((await inst.prompt()) ? 'Fatto! Trovi NestIN tra le app del telefono.' : null); return; }
    if (!openNotifySettings()) setMsg('Dal menu del browser scegli “Aggiungi alla schermata Home” (su iPhone: Condividi, poi “Aggiungi alla schermata Home”).');
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button type="button" className="btn outline" onClick={go}>Installa NestIN sul telefono</button>
      {msg && <div className="muted small">{msg}</div>}
    </div>
  );
}
