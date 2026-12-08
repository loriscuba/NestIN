import { useEffect, useMemo, useState } from 'react';
import { BILL_STATE_META, downloadErrorText, BILLING_MONTHS, cap, eur2, invoiceDeadline, itDate, monthOf, noticeKey, realToday, visibleMonths } from '@nestin/shared';
import { useStore } from '../store';

/** Le librerie PDF/XML si caricano solo quando servono. */
const ex = () => import('../exporters');
const small = { padding: '0 14px', fontSize: 14, minHeight: 36 } as const;

/**
 * Retta del bambino nella scheda: stato del mese scelto e, per chi ha il permesso Fatturazione,
 * le stesse azioni della pagina Fatturazione per un solo bambino
 * (Emetti avviso → Segna pagato → Emetti fattura; Togli avviso / Non pagato finché la fattura non c'è).
 */
export function RettaScheda({ kidId, initialMonth }: { kidId: number; initialMonth: string }) {
  const {
    can, invoices, payNotices, billState, billLines, createNotices, setNoticesPaid, removeNotices, issueInvoices, lastInvoiceDate, school
  } = useStore();
  const billing = can('fatturazione');
  const today = realToday();
  const [monthKey, setMonthKey] = useState(initialMonth);
  const [paidOn, setPaidOn] = useState(today);
  const [invDate, setInvDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const monthChoices = useMemo(() => {
    const vis = visibleMonths(BILLING_MONTHS, (k) => !!invoices[k]?.length || Object.keys(payNotices).some((n) => n.startsWith(`${k}:`)));
    return vis.some((m) => m.key === monthKey) ? vis : [...vis, monthOf(monthKey)].sort((a, b) => a.key.localeCompare(b.key));
  }, [invoices, payNotices, monthKey]);

  const month = monthOf(monthKey);
  const state = billState(monthKey, kidId);
  const notice = payNotices[noticeKey(monthKey, kidId)];
  const inv = (invoices[monthKey] ?? []).find((i) => i.kidId === kidId);
  const preview = state === 'todo' ? billLines(monthKey, kidId) : null;
  const total = inv?.total ?? notice?.total ?? preview?.total ?? 0;
  const lastDate = lastInvoiceDate(Number(invDate.slice(0, 4)));

  // Le librerie PDF/XML si caricano in anticipo: al click il file è pronto subito
  // (alcuni browser non fanno partire un download arrivato troppo dopo il click).
  useEffect(() => { if (billing) void ex().catch(() => {}); }, [billing]);

  const run = async (fn: () => Promise<string | null | void>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const err = await fn();
      setMsg(err ? { ok: false, text: err } : { ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: String((e as Error)?.message ?? e) });
    } finally { setBusy(false); }
  };
  /** Download con errore visibile accanto ai pulsanti. */
  const save = async (fn: (e: Awaited<ReturnType<typeof ex>>) => Promise<void>) => {
    setMsg(null);
    try { await fn(await ex()); } catch (e) { setMsg({ ok: false, text: downloadErrorText(e) }); }
  };
  const noticePdf = () => save(async (e) => { if (notice) await e.download(e.noticesPdf([notice], school), `${e.noticeFileBase(notice)}.pdf`); });

  const meta = BILL_STATE_META[state];
  const label = state === 'todo' && total === 0 ? 'Niente da pagare' : meta.label;
  const detail = inv ? `n. ${inv.number} del ${itDate(inv.date)}${notice?.paidOn ? ` · pagata il ${itDate(notice.paidOn)}` : ''}`
    : state === 'paid' && notice?.paidOn ? `Pagata il ${itDate(notice.paidOn)} · fattura entro ven ${itDate(invoiceDeadline(notice.paidOn))}`
    : state === 'sent' && notice ? `Scadenza ${itDate(notice.due)}${notice.due < today ? ' · scaduta' : ''}${notice.remindedAt ? ' · promemoria inviato' : ''}`
    : '';

  return (
    <div>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <span className="label" style={{ margin: 0 }}>Retta di</span>
        <select className="input" aria-label="Mese della retta" style={{ width: 'auto', minHeight: 36, padding: '0 10px' }} value={monthKey} onChange={(e) => { setMonthKey(e.target.value); setMsg(null); }}>
          {monthChoices.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}</option>)}
        </select>
      </div>
      <div className="row wrap" style={{ gap: 8, marginTop: 6, alignItems: 'center' }}>
        <span className={`badge ${total === 0 && state === 'todo' ? 'navy-soft' : meta.cls}`}>{label}</span>
        {total > 0 && <b>{eur2(total)}</b>}
      </div>
      {detail && <div className="small muted" style={{ marginTop: 4, color: state === 'sent' && notice && notice.due < today ? 'var(--bad-fg)' : undefined }}>{detail}</div>}

      {billing && (
        <div className="row wrap" style={{ gap: 8, marginTop: 10, alignItems: 'center' }}>
          {state === 'todo' && total > 0 && (
            <button className="btn primary" style={small} disabled={busy}
              onClick={() => run(() => createNotices(monthKey, [kidId]), `Avviso di ${month.label} emesso: la famiglia lo vede in NestApp.`)}>
              Emetti avviso
            </button>
          )}
          {state === 'sent' && (
            <>
              <label className="row small" style={{ gap: 6 }}>Pagato il
                <input className="input" type="date" style={{ width: 'auto', minHeight: 36 }} value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value || today)} />
              </label>
              <button className="btn primary" style={small} disabled={busy}
                onClick={() => run(() => setNoticesPaid(monthKey, [kidId], paidOn), 'Segnato pagato: ora puoi emettere la fattura.')}>
                Segna pagato
              </button>
            </>
          )}
          {state === 'paid' && (
            <>
              <label className="row small" style={{ gap: 6 }}>Fattura del
                <input className="input" type="date" style={{ width: 'auto', minHeight: 36 }} value={invDate} min={lastDate || undefined} onChange={(e) => setInvDate(e.target.value || today)} />
              </label>
              <button className="btn primary" style={small} disabled={busy}
                onClick={() => run(() => issueInvoices(monthKey, [kidId], invDate), 'Fattura emessa: PDF e XML qui sopra o in Fatturazione.')}>
                Emetti fattura
              </button>
            </>
          )}
          {(state === 'sent' || state === 'paid') && notice && <button className="btn outline" style={small} disabled={busy} onClick={noticePdf}>Avviso PDF</button>}
          {inv && (
            <>
              <button className="btn outline" style={small} onClick={() => save((e) => e.download(e.invoicesPdf([inv], school), `${e.fileBase(inv)}.pdf`))}>PDF</button>
              <button className="btn outline" style={small} title="File XML FatturaPA per il gestionale" onClick={() => save((e) => e.download(new Blob([e.fatturaPaXml(inv, school)], { type: 'application/xml' }), e.xmlFileName(inv, school)))}>XML</button>
            </>
          )}
          {state === 'paid' && (
            <button className="btn ghost" style={small} disabled={busy}
              onClick={() => run(() => setNoticesPaid(monthKey, [kidId], null), 'Tornato ad avviso inviato.')}>
              Non pagato
            </button>
          )}
          {state === 'sent' && (
            <button className="btn ghost" style={{ ...small, color: 'var(--bad-fg)' }} disabled={busy}
              onClick={() => run(() => removeNotices(monthKey, [kidId]), 'Avviso tolto: puoi riemetterlo con gli importi aggiornati.')}>
              Togli avviso
            </button>
          )}
        </div>
      )}
      {msg && <div className="small" style={{ marginTop: 6, color: msg.ok ? 'var(--ok-fg)' : 'var(--bad-fg)', fontWeight: 600 }}>{msg.text}</div>}
    </div>
  );
}
