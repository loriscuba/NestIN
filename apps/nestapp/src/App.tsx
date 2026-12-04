import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { BrandMark, SECTIONS, classOfKid, cloudConfigured, firstName, subscribeTables, supabase, useClasses, useClassesCloud, useCloud, useNestAppSections, type NestAppSectionKey } from '@nestin/shared';
import { useStore } from './store';
import { Oggi } from './pages/Oggi';
import { Assenza } from './pages/Assenza';
import { Menu } from './pages/Menu';
import { Avvisi } from './pages/Avvisi';
import { AvvisoDettaglio } from './pages/AvvisoDettaglio';
import { Rette } from './pages/Rette';
import { Colloqui } from './pages/Colloqui';
import { CodeLogin, AccountMenu } from './pages/Accesso';
import { NotifyPrompt } from './NotifyPrompt';
import { syncPush } from './push';

/**
 * Sezioni dell'app genitori. Quali si vedono lo decide l'Amministratore in NestIN → Permessi
 * (tabella nestapp_sections; alla partenza solo Colloqui). Il database applica la stessa scelta ai dati.
 */
const SECTIONS_APP: { key: NestAppSectionKey; to: string; label: string; element: React.ReactNode; module: string }[] = [
  { key: 'colloqui', to: '/', label: 'Colloqui', element: <Colloqui />, module: 'colloqui' },
  { key: 'oggi', to: '/oggi', label: 'Oggi', element: <Oggi />, module: 'diario' },
  { key: 'menu', to: '/menu', label: 'Menù', element: <Menu />, module: 'pasti' },
  { key: 'avvisi', to: '/avvisi', label: 'Avvisi', element: <Avvisi />, module: 'comunicazioni' },
  { key: 'rette', to: '/rette', label: 'Rette', element: <Rette />, module: 'rette' }
];

/** Moduli spenti dal superuser in NestIN: spariscono anche qui. */
function useModulesOff(): Set<string> {
  const cloud = useCloud();
  const [off, setOff] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (cloud.role !== 'family' || !supabase) { setOff(new Set()); return; }
    let alive = true;
    const load = async () => {
      const { data } = await supabase!.from('app_modules').select('key, enabled');
      if (alive && data) setOff(new Set(data.filter((m) => !m.enabled).map((m) => m.key as string)));
    };
    void load();
    const stop = subscribeTables('modules', ['app_modules'], () => void load());
    return () => { alive = false; stop(); };
  }, [cloud.role, cloud.userId]);
  return off;
}
const HIDDEN_SUBPAGES = [
  { to: '/assenza', element: <Assenza />, parent: '/oggi' },
  { to: '/avvisi/:id', element: <AvvisoDettaglio />, parent: '/avvisi' }
];

export function App() {
  const cloud = useCloud();
  useClassesCloud();
  const [demo, setDemo] = useState(false); // demo: solo in memoria, ricaricando si torna all'accesso
  const family = cloud.role === 'family';
  useEffect(() => { if (family) void syncPush(); }, [family, cloud.userId]);

  // Con il collegamento attivo, il genitore entra solo con il codice della scuola (o guarda la demo).
  if (cloudConfigured && cloud.role === 'loading') return <Shell><div className="phone-body"><div className="muted" style={{ margin: 'auto' }}>Caricamento…</div></div></Shell>;
  if (cloudConfigured && !family && !demo) return <Shell><CodeLogin onDemo={() => setDemo(true)} /></Shell>;
  return <Main demo={!family} onExitDemo={() => setDemo(false)} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="stage"><div className="phone">{children}</div></div>;
}

function Main({ demo, onExitDemo }: { demo: boolean; onExitDemo: () => void }) {
  const { child, kids, selectChild, newInvoices } = useStore();
  const cls = useClasses();
  const myClass = classOfKid(cls, child.id);
  const off = useModulesOff();
  const { visible } = useNestAppSections();
  const shown = SECTIONS_APP.filter((s) => visible[s.key] && !off.has(s.module));
  const tabs = shown;
  const visibleTo = new Set(tabs.map((t) => t.to));
  return (
    <Shell>
      <header className="phone-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <BrandMark height={48} />
        <AccountMenu demo={demo} onExitDemo={onExitDemo} />
      </header>
      <div className="phone-hero">
        <h1>Ciao, famiglia di {firstName(child.name)}</h1>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className={`badge ${child.sec}`}>{myClass ? `Classe ${myClass.name}` : `Sezione ${SECTIONS[child.sec].name}`}</span>
          {demo && <span style={{ fontSize: 14, color: '#d5ddec' }}>Demo con dati di esempio</span>}
        </div>
        {kids.length > 1 && (
          <div className="row wrap" style={{ gap: 8, marginTop: 4 }} role="group" aria-label="Scegli il bambino">
            {kids.map((k) => (
              <button key={k.id} className={`pchip${k.id === child.id ? ' on' : ''}`} style={{ minHeight: 36 }} aria-pressed={k.id === child.id} onClick={() => selectChild(k.id)}>
                {firstName(k.name)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="phone-body">
        <Routes>
          {shown.length === 0 && <Route path="*" element={<div className="muted" style={{ margin: 'auto' }}>Al momento non ci sono sezioni attive.</div>} />}
          {shown.map((s) => <Route key={s.to} path={s.to} element={s.element} />)}
          {HIDDEN_SUBPAGES.filter((p) => visibleTo.has(p.parent)).map((p) => <Route key={p.to} path={p.to} element={p.element} />)}
          {shown.length > 0 && <Route path="*" element={<Navigate to={shown[0].to} replace />} />}
        </Routes>
      </div>
      {tabs.length > 1 && (
        <nav className="tabs" aria-label="Sezioni app" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              {t.label}
              {t.to === '/rette' && newInvoices.length > 0 && <span className="tab-dot" aria-label="Nuova fattura" />}
            </NavLink>
          ))}
        </nav>
      )}
      {!demo && <NotifyPrompt />}
    </Shell>
  );
}
