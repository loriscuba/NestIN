import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  InstallAppProvider, InstallSteps, PUSH_OFF_PREF, disablePush, enablePush, isIos, prefetchVapid, pushStatus,
  readPref, subscribeTables, supabase, syncPush, useCloud, useInstall, usePref, type InstallAppInfo, type PushStatus
} from '@nestin/shared';
import { Modal } from './Modal';

/**
 * Notifiche al personale di NestIN: prenotazioni, spostamenti e annullamenti dei colloqui fatti dai genitori in NestApp.
 *
 * - Le righe le crea il database (book_meeting / cancel_meeting → tabella staff_notifications), una per destinatario:
 *   Amministratori e maestra interessata, se hanno la sezione Colloqui o Slot colloqui. Le RLS mostrano a ciascuno solo le sue.
 * - Campanella in alto: contatore delle non lette, elenco, "segna come lette". Tutto su Supabase (tempo reale),
 *   niente nel browser.
 * - Push: le stesse notifiche arrivano sul telefono/computer anche a NestIN chiuso (Edge Function push-send).
 */
export interface StaffNotification {
  id: number;
  kind: 'prenotazione' | 'spostamento' | 'annullamento';
  title: string;
  body: string;
  link: string;
  created_at: string;
  read_at: string | null;
}

/** Cartella di NestIN nella guida all'installazione (nome e ultimo passo). */
const NESTIN_APP: InstallAppInfo = {
  name: 'NestIN',
  lastStep: (ios) => <>Aprite NestIN dall’icona e accedete con il vostro nome utente{ios ? ': su iPhone le notifiche arrivano solo così' : ''}.</>,
  btn: 'btn'
};

let openSettings: (() => void) | null = null;
/** Apre la finestra "Notifiche sul dispositivo" da qualunque punto di NestIN. */
export const openNotifySettings = (): boolean => { if (!openSettings) return false; openSettings(); return true; };

function useStaffNotifications(userId: string | undefined) {
  const [items, setItems] = useState<StaffNotification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!supabase || !userId) { setItems([]); return; }
    const { data, error: e } = await supabase.from('staff_notifications')
      .select('id, kind, title, body, link, created_at, read_at')
      .order('created_at', { ascending: false }).limit(50);
    if (e) { setError('Non riesco a leggere le notifiche.'); return; }
    setError(null);
    setItems((data ?? []) as StaffNotification[]);
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    void load();
    const off = subscribeTables('staff-notifiche', ['staff_notifications'], () => { void load(); });
    const vis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); document.removeEventListener('visibilitychange', vis); };
  }, [userId, load]);

  const markRead = async (ids: number[]) => {
    if (!supabase || !ids.length) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (ids.includes(n.id) && !n.read_at ? { ...n, read_at: now } : n)));
    const { error: e } = await supabase.from('staff_notifications').update({ read_at: now }).in('id', ids).is('read_at', null);
    if (e) { setError('Non riesco a segnare le notifiche come lette.'); void load(); }
  };
  return { items, error, markRead };
}

const KIND_ICON: Record<StaffNotification['kind'], string> = { prenotazione: '📅', spostamento: '🔁', annullamento: '✖️' };

/** "adesso", "5 min fa", "3 ore fa", "ieri", "12 dic". */
function ago(iso: string): string {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'adesso';
  if (min < 60) return `${min} min fa`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? '1 ora fa' : `${h} ore fa`;
  if (h < 48) return 'ieri';
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' }).format(d);
}

const BellIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0" />
  </svg>
);

/**
 * Campanella in alto con il numero di notifiche non lette. Si mostra solo al personale collegato
 * con la sezione Colloqui o Slot colloqui (le stesse regole valgono nel database).
 */
export function NotificationBell() {
  const cloud = useCloud();
  const userId = cloud.role === 'staff' ? cloud.userId : undefined;
  const { items, error, markRead } = useStaffNotifications(userId);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [off] = usePref<boolean>(PUSH_OFF_PREF, false);
  const box = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const unread = items.filter((n) => !n.read_at);

  useEffect(() => { openSettings = () => { setOpen(false); setSettings(true); }; return () => { openSettings = null; }; }, []);
  /** All'accesso: se il permesso c'è già e non le hai spente, riallinea l'iscrizione alle push di questo dispositivo. */
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void readPref(userId, PUSH_OFF_PREF, false).then((o) => { if (alive && !o) void syncPush(); });
    return () => { alive = false; };
  }, [userId]);
  useEffect(() => { if (open) void pushStatus(off).then(setPush); }, [open, off, settings]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!userId) return null;
  const go = (n: StaffNotification) => {
    void markRead([n.id]);
    setOpen(false);
    nav(n.link.startsWith('/') ? n.link : '/agenda');
  };

  return (
    <div ref={box} className="bell-wrap">
      <button type="button" className="bell-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread.length ? `Notifiche: ${unread.length} da leggere` : 'Notifiche'} title="Notifiche">
        <BellIcon />
        {unread.length > 0 && <span className="bell-count" aria-hidden="true">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      {open && (
        <div className="bell-panel card" role="dialog" aria-label="Notifiche">
          <div className="bell-head">
            <strong>Notifiche</strong>
            {unread.length > 0 && (
              <button type="button" className="btn ghost bell-all" onClick={() => void markRead(unread.map((n) => n.id))}>Segna tutte come lette</button>
            )}
          </div>
          {push && push !== 'on' && (
            <button type="button" className="bell-push" onClick={() => { setOpen(false); setSettings(true); }}>
              <span aria-hidden>🔔</span>
              <span><b>Ricevi le prenotazioni anche a NestIN chiuso</b><br /><span className="small muted">Attiva le notifiche su questo dispositivo.</span></span>
            </button>
          )}
          {error && <div className="badge bad" role="alert" style={{ whiteSpace: 'normal' }}>{error}</div>}
          {items.length === 0 ? (
            <div className="muted small bell-empty">Nessuna notifica. Qui arrivano le prenotazioni, gli spostamenti e gli annullamenti dei colloqui fatti dai genitori in NestApp.</div>
          ) : (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`bell-item${n.read_at ? '' : ' unread'}`} onClick={() => go(n)}>
                    <span className="bell-ico" aria-hidden>{KIND_ICON[n.kind]}</span>
                    <span className="bell-text">
                      <span className="bell-title">{n.title}{!n.read_at && <span className="visually-hidden"> (da leggere)</span>}</span>
                      <span className="bell-body">{n.body}</span>
                      <span className="bell-time">{ago(n.created_at)}</span>
                    </span>
                    {!n.read_at && <span className="bell-dot" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn ghost bell-foot" onClick={() => { setOpen(false); setSettings(true); }}>Notifiche sul telefono e sul computer</button>
        </div>
      )}
      <Modal open={settings} onClose={() => setSettings(false)} title="Notifiche sul dispositivo" labelledBy="notify-settings-title">
        <NotifySettings />
      </Modal>
    </div>
  );
}

const STATUS: Record<PushStatus, { label: string; cls: string }> = {
  on: { label: 'Attive', cls: 'ok' },
  off: { label: 'Non attive', cls: 'warn' },
  blocked: { label: 'Bloccate', cls: 'bad' },
  'ios-install': { label: 'Serve NestIN installata', cls: 'warn' },
  unsupported: { label: 'Non disponibili', cls: 'bad' }
};

/** Stato delle push su questo dispositivo, Attiva/Disattiva e guida all'installazione (in comune con NestApp). */
function NotifySettings() {
  const [off, setOff] = usePref<boolean>(PUSH_OFF_PREF, false);
  const [st, setSt] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const inst = useInstall();
  const refresh = useCallback(() => { void pushStatus(off).then(setSt); }, [off]);
  useEffect(() => {
    prefetchVapid();
    refresh();
    const vis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [refresh]);

  const turnOn = async () => {
    setBusy(true); setMsg(null);
    const err = await enablePush();
    if (!err) setOff(false);
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Notifiche attive su questo dispositivo.' });
    setSt(err ? await pushStatus(true) : 'on');
  };
  const turnOff = async () => {
    setBusy(true); setMsg(null);
    await disablePush();
    setOff(true);
    setBusy(false);
    setSt('off');
    setMsg({ ok: true, text: 'Notifiche spente su questo dispositivo. Le trovi comunque nella campanella.' });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="stack" style={{ gap: 8 }} aria-labelledby="notify-settings-title">
        <div className="row between" style={{ alignItems: 'center', gap: 8 }}>
          <h3 style={{ fontSize: 19 }}>🔔 Notifiche push</h3>
          {st && <span className={`badge ${STATUS[st].cls}`}>{STATUS[st].label}</span>}
        </div>
        <div className="small muted">
          Ti avvisano quando un genitore prenota, sposta o annulla un colloquio, anche con NestIN chiusa.
          Valgono per questo dispositivo: attivale su ognuno che usi (telefono, computer).
        </div>
        {st === 'on' && <button className="btn outline" disabled={busy} onClick={turnOff}>{busy ? 'Attendere…' : 'Disattiva su questo dispositivo'}</button>}
        {st === 'off' && <button className="btn primary" disabled={busy} onClick={turnOn}>{busy ? 'Attivo…' : 'Attiva notifiche'}</button>}
        {st === 'ios-install' && <div className="small">Su iPhone le notifiche arrivano solo se NestIN è installata sulla schermata Home e aperta da lì: segui la guida qui sotto, poi torna qui e tocca <b>Attiva notifiche</b>.</div>}
        {st === 'unsupported' && <div className="small">Questo browser non riceve notifiche. Usa Chrome, Edge o Firefox sul computer, Chrome su Android, o su iPhone Safari con NestIN installata.</div>}
        {st === 'blocked' && (
          <div className="small stack" style={{ gap: 6 }}>
            <div>Le notifiche sono bloccate per NestIN. Per sbloccarle:</div>
            {isIos() ? (
              <div>Apri <b>Impostazioni</b> dell’iPhone → <b>Notifiche</b> → <b>NestIN</b> → attiva <b>Consenti notifiche</b>.</div>
            ) : (
              <div>
                Sul computer o in Chrome: clicca l’icona a sinistra dell’indirizzo → <b>Notifiche</b> → <b>Consenti</b>.<br />
                Con NestIN installata sul telefono: <b>Impostazioni</b> → <b>App</b> → <b>NestIN</b> → <b>Notifiche</b> → attiva.
              </div>
            )}
            <div>Poi torna qui e tocca <b>Attiva notifiche</b>.</div>
            <button className="btn outline" onClick={refresh}>Ho sbloccato, controlla di nuovo</button>
          </div>
        )}
        {msg && <div className={`badge ${msg.ok ? 'ok' : 'bad'}`} role="status" style={{ whiteSpace: 'normal' }}>{msg.text}</div>}
      </section>
      <section className="stack" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
        <div className="row between" style={{ alignItems: 'center', gap: 8 }}>
          <h3 style={{ fontSize: 19 }}>📲 NestIN sul telefono</h3>
          <span className={`badge ${inst.installed ? 'ok' : 'warn'}`}>{inst.installed ? 'Installata' : 'Non installata'}</span>
        </div>
        <InstallAppProvider value={NESTIN_APP}>
          <InstallSteps />
        </InstallAppProvider>
      </section>
    </div>
  );
}
