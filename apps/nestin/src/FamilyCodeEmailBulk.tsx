import { useEffect, useMemo, useRef, useState } from 'react';
import { SECTIONS, SECTION_IDS, familyCodeEmail, familyCodes, showSections, teachersOfKid, useClasses, visibleClasses, type Kid, type Payer } from '@nestin/shared';
import { CODE_SHOWN_TOKEN, CODE_TOKEN, emailOutcome, familyEmailSubject, familyMessage, kidEmails, kidsFirstNames } from './FamilyCode';

/** Una famiglia da raggiungere: fratelli insieme (stessa famiglia su Supabase) o un bambino da solo. */
interface Group { key: string; kids: Kid[]; emails: string[]; hasCode: boolean }
interface Row { key: string; names: string; kidId: number; detail: string }
interface Report { sent: Row[]; failed: Row[]; missing: Row[]; skipped: number }

const groupLabel = (g: Group) => g.kids.map((k) => k.name).join(', ');

/**
 * Bambini → "Codici via email" (solo Amministratore): manda il codice famiglia di NestApp per email
 * a tutte le famiglie, a una sezione o a una classe. Il codice in chiaro non è salvato da nessuna parte,
 * quindi per mandarlo il server ne genera uno nuovo per ogni famiglia: chi aveva già un codice lo vede
 * cambiare. Per questo, di base, si scrive solo alle famiglie senza codice; rigenerare va scelto apposta.
 * Alla fine: report di chi l'ha ricevuto, chi non ha email nella scheda e gli invii falliti.
 */
export function FamilyCodeEmailBulk({ kids, payers, onOpenKid }: { kids: Kid[]; payers: Record<number, Payer>; onOpenKid: (id: number) => void }) {
  const cls = useClasses();
  const [scope, setScope] = useState('all');
  const [codes, setCodes] = useState<Map<number, boolean> | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [regen, setRegen] = useState(false);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [copied, setCopied] = useState(false);
  const stop = useRef(false);

  const classes = visibleClasses(cls).filter((c) => c.kidIds.length > 0);
  const withSections = showSections(cls.structure);
  const inScope = useMemo(() => kids.filter((k) => {
    if (scope === 'all') return true;
    if (scope.startsWith('sec:')) return k.sec === scope.slice(4);
    if (scope.startsWith('class:')) return cls.classes.find((c) => c.id === Number(scope.slice(6)))?.kidIds.includes(k.id) ?? false;
    return true;
  }), [kids, scope, cls.classes]);

  // Chi ha già un codice (stato letto dal server per tutti i bambini, una volta)
  useEffect(() => {
    let alive = true;
    void familyCodes({ action: 'status', kidIds: kids.map((k) => k.id) }).then((r) => {
      if (!alive) return;
      if (r.error) { setLoadErr(r.error); return; }
      setCodes(new Map((r.status ?? []).map((s) => [s.kidId, !!s.createdAt])));
    });
    return () => { alive = false; };
  }, [kids]);

  const emailsOf = (k: Kid) => { const e = kidEmails(k); return e.length ? e : kidEmails({ email: payers[k.id]?.email }); };
  const groups: Group[] = useMemo(() => {
    const m = new Map<string, Group>();
    for (const k of inScope) {
      const key = k.familyId != null ? `f${k.familyId}` : `k${k.id}`;
      const g = m.get(key) ?? { key, kids: [], emails: [], hasCode: false };
      g.kids.push(k);
      g.emails = [...new Set([...g.emails, ...emailsOf(k)])];
      g.hasCode ||= !!codes?.get(k.id);
      m.set(key, g);
    }
    return [...m.values()].sort((a, b) => groupLabel(a).localeCompare(groupLabel(b), 'it'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inScope, codes, payers]);

  const noEmail = groups.filter((g) => g.emails.length === 0);
  const withCode = groups.filter((g) => g.emails.length > 0 && g.hasCode);
  const toSend = groups.filter((g) => g.emails.length > 0 && (regen || !g.hasCode));
  const rowOf = (g: Group, detail: string): Row => ({ key: g.key, names: groupLabel(g), kidId: g.kids[0].id, detail });

  const run = async () => {
    if (!toSend.length) return;
    const regenCount = toSend.filter((g) => g.hasCode).length;
    const ask = `Mando il codice di NestApp per email a ${toSend.length} ${toSend.length === 1 ? 'famiglia' : 'famiglie'}.`
      + (regenCount ? `\n\nATTENZIONE: ${regenCount} ${regenCount === 1 ? 'famiglia ha' : 'famiglie hanno'} già un codice. Verrà sostituito da quello nuovo dell'email: il codice vecchio smetterà di funzionare per i nuovi accessi (i telefoni già collegati restano collegati).` : '')
      + '\n\nContinuare?';
    if (!window.confirm(ask)) return;
    stop.current = false;
    const rep: Report = { sent: [], failed: [], missing: noEmail.map((g) => rowOf(g, 'Nessuna email nella scheda')), skipped: groups.length - toSend.length - noEmail.length };
    setReport(null);
    setRunning({ done: 0, total: toSend.length });
    let done = 0;
    const queue = [...toSend];
    const worker = async () => {
      for (let g = queue.shift(); g && !stop.current; g = queue.shift()) {
        const names = kidsFirstNames(g.kids.map((k) => k.name));
        const teachers = [...new Set(g.kids.flatMap((k) => teachersOfKid(cls, k.id)))]
          .map((id) => cls.teachers.find((t) => t.id === id)?.name ?? '').filter(Boolean);
        const r = await familyCodeEmail({
          kidIds: g.kids.map((k) => k.id), subject: familyEmailSubject(names), onlyIfNoCode: !regen,
          text: familyMessage(g.kids[0].name, CODE_TOKEN, teachers, { via: 'email', shown: CODE_SHOWN_TOKEN, names })
        });
        if (r.sent) rep.sent.push(rowOf(g, (r.to ?? g.emails).join(', ')));
        else if (r.skipped === 'no_email') rep.missing.push(rowOf(g, 'Nessuna email valida'));
        else if (r.skipped === 'has_code') rep.skipped++;
        else {
          rep.failed.push(rowOf(g, emailOutcome(r) ?? 'Errore'));
          // Senza configurazione o senza login non ha senso continuare con le altre
          if (r.skipped === 'config' || /sessione|Amministratore/i.test(r.error ?? '')) stop.current = true;
        }
        setRunning({ done: ++done, total: toSend.length });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const stopped = queue.length;
    for (const g of queue) rep.failed.push(rowOf(g, 'Non inviata: invio interrotto'));
    setRunning(null);
    setReport(rep);
    if (stopped === 0) {
      // Aggiorna chi ha il codice adesso
      setCodes((c) => { const n = new Map(c); for (const r of rep.sent) for (const k of groups.find((g) => g.key === r.key)?.kids ?? []) n.set(k.id, true); return n; });
    }
  };

  const reportText = (r: Report) => [
    `Codici NestApp via email: ${r.sent.length} inviati, ${r.missing.length} senza email, ${r.failed.length} non riusciti.`,
    r.missing.length ? `\nSenza email:\n${r.missing.map((x) => `- ${x.names}`).join('\n')}` : '',
    r.failed.length ? `\nNon riusciti:\n${r.failed.map((x) => `- ${x.names}: ${x.detail}`).join('\n')}` : ''
  ].filter(Boolean).join('\n');
  const copy = async () => { if (!report) return; try { await navigator.clipboard.writeText(reportText(report)); setCopied(true); } catch { /* ignore */ } };

  const list = (title: string, rows: Row[], tone: 'ok' | 'bad' | 'warn', open = false) => rows.length > 0 && (
    <details open={open} className="small" style={{ marginTop: 4 }}>
      <summary style={{ cursor: 'pointer' }}><span className={`badge ${tone}`}>{rows.length}</span> {title}</summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {rows.map((r) => (
          <li key={r.key} style={{ marginBottom: 4 }}>
            <button className="btn ghost small" style={{ padding: 0, minHeight: 0 }} onClick={() => onOpenKid(r.kidId)}><b>{r.names}</b></button>
            <span className="muted"> · {r.detail}</span>
          </li>
        ))}
      </ul>
    </details>
  );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="small muted">
        Ogni famiglia riceve lo stesso messaggio di WhatsApp: link che apre NestApp, codice famiglia e guida.
        Le email sono quelle dei genitori nella scheda del bambino (o, se mancano, quella dell’intestatario fattura).
        Fratelli nella stessa famiglia ricevono una sola email.
      </div>
      <label>A chi
        <select className="input" value={scope} disabled={!!running} onChange={(e) => { setScope(e.target.value); setReport(null); }}>
          <option value="all">Tutte le famiglie ({kids.length} bambini)</option>
          {withSections && <optgroup label="Sezione">{SECTION_IDS.map((id) => <option key={id} value={`sec:${id}`}>{SECTIONS[id]?.name ?? id}</option>)}</optgroup>}
          {cls.structure !== 'solo_sezioni' && classes.length > 0 && (
            <optgroup label="Classe">
              {[...classes].sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true })).map((c) => <option key={c.id} value={`class:${c.id}`}>{c.name}</option>)}
            </optgroup>
          )}
        </select>
      </label>

      {loadErr && <div className="badge bad" style={{ whiteSpace: 'normal' }}>{loadErr}</div>}
      {!codes && !loadErr && <div className="muted small">Controllo chi ha già un codice…</div>}

      {codes && !report && (
        <div className="stack" style={{ gap: 6 }}>
          <div><b>{groups.length}</b> {groups.length === 1 ? 'famiglia' : 'famiglie'} in questo gruppo:</div>
          <div className="small">✉️ Riceveranno l’email: <b>{toSend.length}</b></div>
          {withCode.length > 0 && !regen && <div className="small">🔑 Hanno già un codice (saltate): <b>{withCode.length}</b></div>}
          {list('senza email: aggiungetela con “Modifica dati” nella scheda', noEmail.map((g) => rowOf(g, 'Nessuna email nella scheda')), 'warn')}
          {withCode.length > 0 && (
            <label className="row" style={{ gap: 8, alignItems: 'flex-start', marginTop: 6 }}>
              <input type="checkbox" checked={regen} disabled={!!running} onChange={(e) => setRegen(e.target.checked)} style={{ marginTop: 3 }} />
              <span className="small">
                Manda un codice nuovo anche alle {withCode.length} famiglie che hanno già un codice.
                <b> Il loro codice attuale smetterà di funzionare</b> per i nuovi accessi (i telefoni già collegati restano collegati).
              </span>
            </label>
          )}
        </div>
      )}

      {running && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="small">Invio in corso: {running.done} di {running.total}…</div>
          <div style={{ height: 8, borderRadius: 99, background: 'var(--line-soft)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(running.done / Math.max(1, running.total)) * 100}%`, background: 'var(--accent, #17305E)', transition: 'width .2s' }} />
          </div>
          <button className="btn outline small" onClick={() => { stop.current = true; }}>Interrompi</button>
        </div>
      )}

      {report && (
        <div className="card" style={{ padding: 14, gap: 6 }}>
          <div className="label">Report invio</div>
          <div>✅ Inviate: <b>{report.sent.length}</b> · ✉️ Senza email: <b>{report.missing.length}</b> · ⚠️ Non riuscite: <b>{report.failed.length}</b>{report.skipped > 0 && <> · Saltate (già con codice): <b>{report.skipped}</b></>}</div>
          {list('non riuscite (il codice vecchio, se c’era, resta valido)', report.failed, 'bad', true)}
          {list('senza email', report.missing, 'warn', true)}
          {list('inviate', report.sent, 'ok')}
          <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
            <button className="btn outline small" onClick={copy}>{copied ? '✓ Copiato' : 'Copia report'}</button>
            <button className="btn ghost small" onClick={() => { setReport(null); setCopied(false); }}>Nuovo invio</button>
          </div>
        </div>
      )}

      {!report && (
        <button className="btn primary" disabled={!codes || !!running || toSend.length === 0} onClick={run}>
          {running ? 'Invio…' : toSend.length ? `Invia ${toSend.length} $email` : 'Nessuna email da inviare'}
        </button>
      )}
    </div>
  );
}
