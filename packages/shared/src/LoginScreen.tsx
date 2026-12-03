import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';
import { Login } from './CloudAccount';
import { cloudConfigured, pingCloud, signOut, useCloud } from './cloud';

const DEMO_KEY = 'nestin.demoMode';
/** Modalità demo (dati di esempio in memoria) scelta perché Supabase non risponde: vale solo per questa scheda. */
export const isDemoMode = (): boolean => { try { return sessionStorage.getItem(DEMO_KEY) === '1'; } catch { return false; } };
const setDemoMode = (on: boolean) => { try { on ? sessionStorage.setItem(DEMO_KEY, '1') : sessionStorage.removeItem(DEMO_KEY); } catch { /* ignore */ } };

/**
 * Schermata di accesso mostrata all'apertura di NestIN, prima di qualsiasi pagina.
 * Se Supabase non è raggiungibile (o non configurato) si può entrare in modalità demo con dati di esempio (non salvati).
 */
export function LoginScreen({ onDemo }: { onDemo: () => void }) {
  const cloud = useCloud();
  const [leaving, setLeaving] = useState(false);
  const [reachable, setReachable] = useState<boolean | null>(null);
  useEffect(() => {
    if (cloud.role !== 'local') return;
    let alive = true;
    pingCloud().then((ok) => { if (alive) setReachable(ok); });
    return () => { alive = false; };
  }, [cloud.role]);
  const offline = !cloudConfigured || reachable === false || (!!cloud.error && cloud.role === 'local');
  const enterDemo = () => { setDemoMode(true); onDemo(); };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: 'var(--cream, #F8F4EC)' }}>
      <div className="card" style={{ width: 'min(400px, 100%)', gap: 18, padding: 28, boxShadow: '0 12px 32px rgba(23,48,94,.12)' }}>
        <BrandMark />
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>NestIN</h1>
          <div className="muted">Gestionale per segreteria e insegnanti</div>
        </div>
        {cloud.role === 'loading' ? (
          <div className="muted">Collegamento in corso…</div>
        ) : cloud.role === 'family' || cloud.role === 'other' ? (
          <>
            <div className="badge warn" style={{ whiteSpace: 'normal' }}>
              {cloud.error ?? (cloud.role === 'family'
                ? 'Questo è un account famiglia: le famiglie usano l’app NestApp.'
                : 'Questo account non è abilitato a NestIN. Chiedi all’Amministratore.')}
            </div>
            <button className="btn outline" disabled={leaving} onClick={async () => { setLeaving(true); await signOut(); setLeaving(false); }}>
              Esci e accedi con un altro account
            </button>
          </>
        ) : cloudConfigured ? (
          <Login who="gestore" />
        ) : null}
        {offline && cloud.role !== 'loading' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <div className="muted small">
              {cloudConfigured ? 'Il server non risponde. Puoi provare la demo con dati di esempio: niente viene salvato.' : 'Collegamento al server non configurato in questa versione.'}
            </div>
            <button className="btn outline" onClick={enterDemo}>Entra in modalità demo</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Esce dalla modalità demo (torna alla schermata di accesso). */
export const leaveDemoMode = () => setDemoMode(false);
