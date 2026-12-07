import { useMemo, useState } from 'react';
import { BILL_STATE_META, DEFAULT_MONTH, SCHOOL_MONTHS, visibleMonths, cap, eur2, firstName, invoiceDeadline, itDate, lastName, monthOf, noticeKey, realToday, SECTIONS } from '@nestin/shared';
import { useStore } from '../store';

/** Mese da mostrare: sempre il mese in corso (i mesi passati restano nel menu se hanno avvisi). */
export function retteMonth(_keys?: string[]): string {
  return realToday().slice(0, 7) || DEFAULT_MONTH;
}

/** Rette: incassi degli avvisi di pagamento. Segnare "pagata" qui rende la fattura emettibile in Fatturazione. */
export function Rette() {
  const { kids, payNotices, billState, setNoticesPaid, remindNotices, attGen, genAtt, can } = useStore();
  const today = realToday();
  const [monthKey, setMonthKey] = useState(() => retteMonth(Object.keys(payNotices)));
  const [paidOn, setPaidOn] = useState(today);
  const [err, setErr] = useState<string | null>(null);
  const month = monthOf(monthKey);
  const monthChoices = useMemo(() => {
    const vis = visibleMonths(SCHOOL_MONTHS, (k) => Object.keys(payNotices).some((n) => n.startsWith(`${k}:`)));
    return vis.some((m) => m.key === monthKey) ? vis : [...vis, monthOf(monthKey)].sort((a, b) => a.key.localeCompare(b.key));
  }, [payNotices, monthKey]);

  const rows = useMemo(() => kids.map((k) => ({ kid: k, n: payNotices[noticeKey(monthKey, k.id)], st: billState(monthKey, k.id) })).filter((r) => r.n), [kids, payNotices, monthKey, billState]);
  const dovuto = rows.reduce((a, r) => a + r.n!.total, 0);
  const incassato = rows.filter((r) => r.st !== 'sent').reduce((a, r) => a + r.n!.total, 0);
  const unpaid = rows.filter((r) => r.st === 'sent');
  const late = unpaid.filter((r) => r.n!.due < today);
  const allReminded = unpaid.length > 0 && unpaid.every((r) => r.n!.remindedAt);
  const cols = 'minmax(0,3fr) minmax(0,1fr) minmax(0,1fr) minmax(0,2.4fr) minmax(0,1.6fr)';
  const act = async (p: Promise<string | null>) => setErr(await p);

  return (
    <section className="stack">
      <div className="card" style={{ padding: '18px 24px' }}>
        <div className="row between wrap">
          <label className="row" style={{ gap: 10, fontWeight: 700 }}>
            Mese
            <select className="input" style={{ width: 'auto' }} value={monthKey} onChange={(e) => setMonthKey(e.target.value)}>
              {monthChoices.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}</option>)}
            </select>
          </label>
          <label className="row small" style={{ gap: 8 }}>
            Data dell'incasso
            <input className="input" type="date" style={{ width: 'auto' }} value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value || today)} />
          </label>
        </div>
        <div className="muted small">Qui ci sono gli avvisi di pagamento inviati. Quando arriva il bonifico segna “Pagata”: la fattura diventa emettibile in Fatturazione (entro il venerdì di quella settimana).</div>
      </div>

      <div className="grid3">
        <div className="card" style={{ padding: 22, gap: 4 }}>
          <div className="label">Incassato</div>
          <div className="big" style={{ fontSize: 40, color: 'var(--ok-fg)' }}>{eur2(incassato)}</div>
          <div className="muted small">su {eur2(dovuto)} di {month.label.split(' ')[0]}</div>
        </div>
        <div className="card" style={{ padding: 22, gap: 4 }}>
          <div className="label">Da incassare</div>
          <div className="big" style={{ fontSize: 40 }}>{eur2(dovuto - incassato)}</div>
          <div className="muted small">{unpaid.length} famiglie{late.length ? ` · ${late.length} oltre la scadenza` : ''}</div>
        </div>
        <div className="card sun" style={{ padding: 22, gap: 10 }}>
          <div className="label" style={{ color: 'var(--warn-fg)' }}>Promemoria</div>
          <div className="small">Un messaggio gentile a chi non ha ancora pagato l'avviso.</div>
          {unpaid.length > 0 && !allReminded && <button className="btn primary" onClick={() => act(remindNotices(monthKey, unpaid.map((r) => r.kid.id)))}>Segna promemoria a {unpaid.length} famiglie</button>}
          {allReminded && <div className="badge ok" style={{ padding: 10, borderRadius: 12 }}>Promemoria segnati (invio simulato)</div>}
        </div>
      </div>

      {err && <div className="small" style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--bad-bg)', color: 'var(--bad-fg)' }}>{err}</div>}

      <div className="card" style={{ padding: '20px 24px' }}>
        <div className="row between wrap">
          <div>
            <div className="big" style={{ fontSize: 22 }}>Attestazione per la detrazione nel 730</div>
            <div className="muted small">Un documento per ogni famiglia con le rette pagate nell'anno, pronto a gennaio.</div>
          </div>
          {!attGen && <button className="btn outline" onClick={genAtt}>Genera {kids.length} attestazioni</button>}
          {attGen && <div className="badge ok" style={{ padding: '10px 16px', borderRadius: 12 }}>{kids.length} attestazioni pronte in PDF (esempio)</div>}
        </div>
      </div>

      <div className="card">
        <div className="row between wrap">
          <h2>Rette di {month.label}</h2>
          {unpaid.length > 0 && <button className="btn outline" onClick={() => act(setNoticesPaid(monthKey, unpaid.map((r) => r.kid.id), paidOn))}>Segna tutte pagate il {itDate(paidOn)}</button>}
        </div>
        {rows.length === 0 && (
          <div className="muted small">Nessun avviso di pagamento per {month.label}.{can('fatturazione') ? ' Crealo dalla pagina Fatturazione.' : ''}</div>
        )}
        {rows.length > 0 && <div className="table-head" style={{ gridTemplateColumns: cols }}><span>Famiglia</span><span>Importo</span><span>Scadenza</span><span>Stato</span><span /></div>}
        {rows.map(({ kid: k, n, st }) => {
          const isLate = st === 'sent' && n!.due < today;
          return (
            <div key={k.id} className="table-row" style={{ gridTemplateColumns: cols }}>
              <span style={{ display: 'flex', flexDirection: 'column' }}><b>Famiglia {lastName(k.name)}</b><span className="muted small">{firstName(k.name)} · {SECTIONS[k.sec].name}</span></span>
              <span>{eur2(n!.total)}</span>
              <span className="muted">{itDate(n!.due).slice(0, 5)}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                <span className={`badge ${isLate ? 'bad' : BILL_STATE_META[st].cls}`}>{isLate ? 'In ritardo' : st === 'paid' ? 'Pagata' : BILL_STATE_META[st].label}</span>
                {st === 'sent' && n!.remindedAt && <span className="muted small">Promemoria inviato</span>}
                {st === 'paid' && n!.paidOn && <span className="muted small">il {itDate(n!.paidOn)} · fattura entro ven {itDate(invoiceDeadline(n!.paidOn))}</span>}
              </span>
              <span style={{ justifySelf: 'end' }} className="row">
                {st === 'sent' && <button className="btn outline" style={{ padding: '0 16px', fontSize: 14 }} onClick={() => act(setNoticesPaid(monthKey, [k.id], paidOn))}>Segna pagata</button>}
                {st === 'paid' && <button className="btn ghost" style={{ padding: '0 12px', fontSize: 13 }} onClick={() => act(setNoticesPaid(monthKey, [k.id], null))}>Annulla</button>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
