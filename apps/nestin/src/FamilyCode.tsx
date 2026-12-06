import { useEffect, useState } from 'react';
import { SCHOOL, familyCodes, firstName, isAdmin, useCloud, type FamilyCodeStatus } from '@nestin/shared';

const NESTAPP_URL = 'https://loriscuba.github.io/NestIN/nestapp/';
const GUIDE_URL = `${NESTAPP_URL}#/guida`;
const when = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Scheda del bambino → "Accesso a NestApp" (solo Amministratore collegato).
 * Genera il codice famiglia da consegnare ai genitori: con quel codice NestApp si apre sul loro bambino.
 * Il codice si vede solo appena creato (nel database resta l'impronta); rigenerarlo annulla il precedente.
 */
/** "K7MQ3XPA" → "K7MQ-3XPA", come lo vede il genitore in NestApp. */
const fmt = (c: string) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

/**
 * Cellulare italiano dal "Contatto principale" (es. "Mamma · 340 000 0001") nel formato di wa.me (393400000001).
 * Senza un numero riconoscibile WhatsApp chiede a chi mandarlo.
 */
export function waPhone(contatto: string | undefined): string | null {
  const digits = (contatto ?? '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
  if (/^393\d{8,9}$/.test(digits)) return digits;
  if (/^3\d{8,9}$/.test(digits)) return `39${digits}`;
  return null;
}

/** Messaggio pronto per i genitori: link che entra da solo, codice da salvare, guida all'installazione. */
export function familyMessage(kidName: string, code: string): string {
  const c = fmt(code);
  return [
    `Ciao! Siamo ${SCHOOL.short} 🐧`,
    `Ecco l’accesso a *NestApp*, l’app della scuola per prenotare il colloquio con la maestra di ${firstName(kidName)}.`,
    '',
    `1️⃣ Aprite questo link, l’app entra da sola:`,
    `${NESTAPP_URL}#/?codice=${code}`,
    '',
    `2️⃣ Il vostro codice famiglia è: *${c}*`,
    `Salvatelo sul telefono (fissate questo messaggio o copiatelo nelle Note): serve per entrare dopo aver installato l’app o da un altro telefono.`,
    '',
    `3️⃣ Come installare l’app e prenotare il colloquio:`,
    GUIDE_URL,
    '',
    `Il codice vale per tutta la famiglia, anche sul telefono dell’altro genitore. Per favore non giratelo ad altri.`
  ].join('\n');
}

export function FamilyCode({ kidId, kidName, contatto }: { kidId: number; kidName: string; contatto?: string }) {
  const cloud = useCloud();
  const [st, setSt] = useState<FamilyCodeStatus | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const admin = isAdmin(cloud);

  useEffect(() => {
    setCode(null); setErr(null); setSt(null); setCopied(false);
    if (!admin) return;
    let alive = true;
    void familyCodes({ action: 'status', kidIds: [kidId] }).then((r) => {
      if (!alive) return;
      if (r.error) setErr(r.error); else setSt(r.status?.[0] ?? null);
    });
    return () => { alive = false; };
  }, [kidId, admin]);

  if (!admin) return null;
  const has = !!st?.createdAt;
  const link = code ? `${NESTAPP_URL}#/?codice=${code}` : '';
  const generate = async () => {
    if (has && !window.confirm('Il codice attuale smetterà di funzionare per i nuovi accessi (i telefoni già collegati restano collegati). Continuare?')) return;
    setBusy(true); setErr(null);
    const r = await familyCodes({ action: 'generate', kidId });
    setBusy(false);
    if (r.error || !r.code) { setErr(r.error ?? 'Non riesco a generare il codice.'); return; }
    setCode(r.code);
    setSt((s) => ({ kidId, familyId: s?.familyId ?? null, createdAt: new Date().toISOString(), lastUsedAt: null }));
  };
  const message = code ? familyMessage(kidName, code) : '';
  const phone = waPhone(contatto);
  // wa.me apre WhatsApp (app o WhatsApp Web) con il messaggio scritto: l'invio lo fa chi preme "Invia".
  const waLink = code ? `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(message)}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); } catch { /* ignore */ }
  };

  return (
    <div style={{ borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
      <div className="label">Accesso a NestApp (genitori)</div>
      <div className="small muted" style={{ marginBottom: 8 }}>
        {has
          ? <>Codice creato il {when(st!.createdAt!)}{st!.lastUsedAt ? `, ultimo accesso il ${when(st!.lastUsedAt)}` : ', non ancora usato'}. Vale per tutti i figli della famiglia.</>
          : 'Nessun codice ancora. Generalo e consegnalo ai genitori: con il codice l’app si apre sul loro bambino.'}
      </div>
      {code && (
        <div className="card" style={{ padding: 14, gap: 8, background: 'var(--warn-bg)', border: 0, marginBottom: 8 }}>
          <div className="small">Codice da consegnare (si vede solo ora):</div>
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, fontFamily: 'ui-monospace, monospace' }}>{fmt(code)}</div>
          <div className="small" style={{ wordBreak: 'break-all' }}>Link diretto: {link}</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <a className="btn small" href={waLink} target="_blank" rel="noopener noreferrer" style={{ background: '#1f8f4e', borderColor: '#1f8f4e', color: '#fff' }}>
              Invia su WhatsApp
            </a>
            <button className="btn outline small" onClick={copy}>{copied ? '✓ Copiato' : 'Copia messaggio'}</button>
          </div>
          <div className="small muted">
            {phone
              ? <>WhatsApp si apre sulla chat del contatto principale ({contatto}): controllate il messaggio e premete Invia.</>
              : 'Nessun cellulare nel contatto principale: WhatsApp vi chiederà a chi mandarlo.'}
          </div>
          <details className="small">
            <summary style={{ cursor: 'pointer' }}>Vedi il messaggio</summary>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 6, wordBreak: 'break-word' }}>{message}</div>
          </details>
        </div>
      )}
      {err && <div className="badge bad" style={{ whiteSpace: 'normal', marginBottom: 8 }}>{err}</div>}
      <button className="btn" disabled={busy} onClick={generate}>{busy ? 'Genero…' : has ? 'Rigenera codice' : 'Genera codice'}</button>
    </div>
  );
}
