import { useEffect, useState } from 'react';
import { DEFAULT_MONTH, useSchoolBilling, SECTIONS, cap, eur, eur2, itDate, monthOf, type Invoice, type SchoolBilling } from '@nestin/shared';
import { useStore } from '../store';

/** jsPDF si carica solo quando il genitore scarica una fattura. */
async function downloadPdf(inv: Invoice, school: SchoolBilling) {
  const p = await import('@nestin/shared/invoicePdf');
  p.download(p.invoicesPdf([inv], school), `${p.fileBase(inv)}.pdf`);
}

export function Rette() {
  const { child, paid, pay, invoices, newInvoices, markInvoicesSeen } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  /** Dati di chi fattura: da Supabase se la famiglia ha fatto l'accesso, altrimenti quelli di esempio. */
  const { school } = useSchoolBilling();
  const month = monthOf(DEFAULT_MONTH);
  const current = invoices.find((i) => i.monthKey === DEFAULT_MONTH);
  const amount = current ? current.total : SECTIONS[child.sec].retta;

  /** Tiene l'evidenza "Nuova" visibile qualche secondo, poi la segna come vista. */
  useEffect(() => {
    if (!newInvoices.length) return;
    const t = setTimeout(markInvoicesSeen, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newInvoices.join(',')]);

  const get = async (inv: Invoice) => {
    setBusy(inv.number);
    try { await downloadPdf(inv, school); } finally { setBusy(null); }
  };

  return (
    <>
      <div className={`pcard${current && newInvoices.includes(current.monthKey) ? ' inv-new' : ''}`} style={{ padding: 18, gap: 10 }}>
        <div className="row between">
          <h2 style={{ fontSize: 21 }}>Retta di {month.label.split(' ')[0]}</h2>
          <span className={`badge ${paid ? 'ok' : 'warn'}`}>{paid ? 'Pagata' : 'Da pagare'}</span>
        </div>
        <div className="big" style={{ fontSize: 40 }}>{current ? eur2(amount) : eur(amount)}</div>
        <div className="muted small">
          Scadenza {current ? itDate(current.due) : `10 ${month.label.split(' ')[0]}`}
          {current && current.lines.length > 1 ? ` · ${current.lines.map((l) => (l.kind === 'retta' ? 'retta' : l.kind === 'bollo' ? 'bollo' : l.desc.split(' – ')[0])).join(' + ')}` : ''}
        </div>
        {current ? (
          <button className="pbtn outline" disabled={busy === current.number} onClick={() => get(current)}>
            {busy === current.number ? 'Preparo…' : `Scarica la fattura n. ${current.number}`}
          </button>
        ) : (
          <div className="small" style={{ background: 'var(--line-soft)', borderRadius: 12, padding: 12 }}>
            La fattura di {month.label.split(' ')[0]} non è ancora stata emessa. Comparirà qui appena la segreteria la emette.
          </div>
        )}
        {!paid && <button className="pbtn primary" onClick={pay}>Paga ora</button>}
        {paid && <div className="badge ok" style={{ padding: 12, borderRadius: 12, fontSize: 14 }}>Pagamento ricevuto. Questa è una simulazione per la demo.</div>}
      </div>

      <div className="pcard" style={{ padding: 18, gap: 4 }}>
        <div className="label">Le tue fatture</div>
        {invoices.length === 0 && <div className="muted small">Nessuna fattura emessa.</div>}
        {invoices.map((inv) => {
          const isNew = newInvoices.includes(inv.monthKey);
          const isPaid = inv.monthKey < DEFAULT_MONTH || (inv.monthKey === DEFAULT_MONTH && paid);
          return (
            <div key={inv.number} className={`inv-row${isNew ? ' inv-new' : ''}`}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <b>{cap(inv.monthLabel.split(' ')[0])} {inv.monthLabel.split(' ')[1]}</b>
                <span className="muted small">n. {inv.number} · {eur2(inv.total)}</span>
                <span>
                  {isNew ? <span className="badge warn">Nuova</span> : <span className={`badge ${isPaid ? 'ok' : 'warn'}`}>{isPaid ? 'Pagata' : 'Da pagare'}</span>}
                </span>
              </div>
              <button className="pbtn outline" disabled={busy === inv.number} onClick={() => get(inv)} aria-label={`Scarica la fattura di ${inv.monthLabel}`}>
                {busy === inv.number ? 'Preparo…' : 'PDF'}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
