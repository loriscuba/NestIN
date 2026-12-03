import { useEffect, useState } from 'react';
import { familyCodes, isAdmin, useCloud, type FamilyCodeStatus } from '@nestin/shared';

const NESTAPP_URL = 'https://loriscuba.github.io/NestIN/nestapp/';
const when = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Scheda del bambino → "Accesso a NestApp" (solo Amministratore collegato).
 * Genera il codice famiglia da consegnare ai genitori: con quel codice NestApp si apre sul loro bambino.
 * Il codice si vede solo appena creato (nel database resta l'impronta); rigenerarlo annulla il precedente.
 */
export function FamilyCode({ kidId, kidName }: { kidId: number; kidName: string }) {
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
  const copy = async () => {
    const text = `Codice NestApp per la famiglia di ${kidName}: ${code}\nApri ${link} oppure scarica l'app e inserisci il codice.`;
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* ignore */ }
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
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, fontFamily: 'ui-monospace, monospace' }}>{code}</div>
          <div className="small" style={{ wordBreak: 'break-all' }}>Link diretto: {link}</div>
          <button className="btn outline small" style={{ alignSelf: 'start' }} onClick={copy}>{copied ? '✓ Copiato' : 'Copia messaggio per i genitori'}</button>
        </div>
      )}
      {err && <div className="badge bad" style={{ whiteSpace: 'normal', marginBottom: 8 }}>{err}</div>}
      <button className="btn" disabled={busy} onClick={generate}>{busy ? 'Genero…' : has ? 'Rigenera codice' : 'Genera codice'}</button>
    </div>
  );
}
