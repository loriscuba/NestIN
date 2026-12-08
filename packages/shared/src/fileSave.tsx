import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

/* Salvataggio dei file generati nel browser (PDF, ZIP, XML, CSV).

   Da PC e Android basta un link con l'attributo `download`.
   Su iPhone/iPad, e soprattutto nell'app installata (PWA a schermo intero), quel link
   spesso non fa nulla: il file si salva invece con il foglio di condivisione di iOS
   ("Salva su File", Mail, WhatsApp…). La condivisione però deve partire da un tocco
   recente: se il file ci ha messo troppo a prepararsi, mostriamo un riquadro
   "File pronto" con un pulsante da toccare. */

/** `desktop`: il download è già partito, mostriamo solo un avviso con "Scarica di nuovo". */
type Pending = { file: File; url: string; desktop?: boolean };

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** iPhone o iPad (anche iPad che si presenta come Mac). */
export function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf', zip: 'application/zip', xml: 'application/xml', csv: 'text/csv', json: 'application/json', txt: 'text/plain',
};

function toFile(blob: Blob, name: string): File {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const type = blob.type || MIME[ext] || 'application/octet-stream';
  return new File([blob], name, { type });
}

function canShareFile(file: File): boolean {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }); } catch { return false; }
}

/** Dove agganciare link e riquadri: dentro la finestra modale aperta, se c'è.
    Con un <dialog> aperto con showModal() il resto della pagina è "inerte": un link fuori
    dal dialog può non partire (Safari) e un riquadro fuori resta nascosto dietro. */
function host(): HTMLElement {
  const open = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  return open.length ? open[open.length - 1] : document.body;
}

function anchorDownload(url: string, name: string, newTab = false) {
  const a = document.createElement('a');
  a.href = url;
  if (newTab) { a.target = '_blank'; a.rel = 'noopener'; } else a.download = name;
  // Non display:none (alcuni browser ignorano il click su link nascosti): fuori schermo.
  a.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;';
  host().appendChild(a);
  a.click();
  a.remove();
}

/** Apre il foglio di condivisione. true = fatto (o annullato dall'utente), false = serve un altro tocco. */
async function share(file: File): Promise<boolean> {
  try {
    await navigator.share({ files: [file], title: file.name });
    return true;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'AbortError') return true; // l'utente ha chiuso il foglio
    if (name === 'NotAllowedError') return false; // tocco scaduto
    throw e;
  }
}

/** Salva un file generato. Da PC scarica subito; su iPhone usa la condivisione o il riquadro "File pronto". */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  const file = toFile(blob, name);
  if (isAppleMobile()) {
    const active = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive;
    if (canShareFile(file) && active !== false && (await share(file))) return;
    showPending(file);
    return;
  }
  // PC: download classico. Restano visibili per qualche secondo il nome del file e
  // "Scarica di nuovo", un link vero da cliccare se il browser non l'ha fatto partire.
  showPending(file, true);
  anchorDownload(pending!.url, name);
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

function showPending(file: File, desktop = false) {
  if (pending) { const u = pending.url; setTimeout(() => URL.revokeObjectURL(u), 60_000); }
  clearTimeout(hideTimer);
  pending = { file, url: URL.createObjectURL(file), desktop };
  if (desktop) hideTimer = setTimeout(closePending, 12_000);
  emit();
}

function closePending() {
  clearTimeout(hideTimer);
  if (pending) { const u = pending.url; setTimeout(() => URL.revokeObjectURL(u), 60_000); }
  pending = null;
  emit();
}

/** Testo leggibile per un errore di download (anche quando l'app è stata aggiornata mentre era aperta). */
export function downloadErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (/dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically|ChunkLoadError/i.test(msg)) {
    return "Download non riuscito: è uscita una nuova versione dell'app. Chiudi e riapri l'app (o ricarica la pagina) e riprova.";
  }
  return `Download non riuscito${msg ? `: ${msg}` : ''}. Riprova; se continua, avvisaci.`;
}

/** Riquadro "File pronto" per iPhone: va montato una volta nella radice dell'app. */
export function FileSaveSheet() {
  const p = useSyncExternalStore(subscribe, () => pending, () => null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setErr(null), [p]);
  if (!p) return null;
  if (p.desktop) return <DesktopToast p={p} />;
  const sharable = canShareFile(p.file);
  const isPdf = p.file.type === 'application/pdf';

  const onSave = async () => {
    setErr(null);
    try {
      if (sharable && (await share(p.file))) { closePending(); return; }
      anchorDownload(p.url, p.file.name, isPdf);
    } catch (e) {
      setErr(downloadErrorText(e));
    }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="File pronto"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(23, 48, 94, 0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={closePending}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: '#fff', width: '100%', maxWidth: 520, borderRadius: '24px 24px 0 0', padding: '24px 20px calc(24px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12, color: 'var(--navy, #17305e)' }}>
        <h2 style={{ margin: 0, fontSize: 21 }}>File pronto</h2>
        <p style={{ margin: 0, wordBreak: 'break-all', fontWeight: 600 }}>{p.file.name}</p>
        <p style={{ margin: 0, fontSize: 15, opacity: 0.8 }}>
          {sharable
            ? 'Tocca "Salva o condividi": si apre la condivisione di iPhone. Scegli "Salva su File" per tenerlo, oppure Mail o WhatsApp per mandarlo.'
            : isPdf ? 'Tocca Apri: il PDF si apre e puoi salvarlo con il tasto Condividi.' : 'Tocca Salva per scaricarlo.'}
        </p>
        {err && <p role="alert" style={{ margin: 0, color: 'var(--bad-fg, #b42318)', fontSize: 15 }}>{err}</p>}
        <button type="button" onClick={() => void onSave()}
          style={{ minHeight: 52, borderRadius: 999, border: 0, background: 'var(--navy, #17305e)', color: '#fff', fontSize: 18, fontWeight: 700, cursor: 'pointer' }}>
          {sharable ? 'Salva o condividi' : isPdf ? 'Apri' : 'Salva'}
        </button>
        <button type="button" onClick={closePending}
          style={{ minHeight: 46, borderRadius: 999, border: '2px solid var(--line, #d9d4c7)', background: '#fff', color: 'inherit', fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>
          Chiudi
        </button>
      </div>
    </div>,
    host()
  );
}

/** PC: avviso in basso con il nome del file e un link per riscaricarlo. */
function DesktopToast({ p }: { p: Pending }) {
  return createPortal(
    <div role="status"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 1000, maxWidth: 420, background: 'var(--navy, #17305e)', color: '#fff', borderRadius: 14, padding: '12px 14px', boxShadow: '0 8px 24px rgba(0,0,0,.25)', display: 'flex', gap: 12, alignItems: 'center', fontSize: 14 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        Download avviato: <b style={{ wordBreak: 'break-all' }}>{p.file.name}</b><br />
        <span style={{ opacity: 0.85 }}>Non lo vedi nei Download? </span>
        <a href={p.url} download={p.file.name} style={{ color: '#fff', fontWeight: 700, textDecoration: 'underline' }}>Scarica di nuovo</a>
      </span>
      <button type="button" onClick={closePending} aria-label="Chiudi avviso"
        style={{ background: 'transparent', border: 0, color: '#fff', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>×</button>
    </div>,
    host()
  );
}
