import { useEffect, useState } from 'react';
import { useSchoolBilling, cap, invoiceTitle, eur2, invoiceDeadline, itDate, realToday, downloadErrorText, type Invoice, type PaymentNotice, type SchoolBilling } from '@nestin/shared';
import { useStore } from '../store';

/** jsPDF si carica solo quando il genitore scarica un documento. */
async function downloadPdf(inv: Invoice, school: SchoolBilling) {
  const p = await import('@nestin/shared/invoicePdf');
  await p.download(p.invoicesPdf([inv], school), `${p.fileBase(inv)}.pdf`);
}
async function downloadNotice(n: PaymentNotice, school: SchoolBilling) {
  const p = await import('@nestin/shared/invoicePdf');
  await p.download(p.noticesPdf([n], school), `${p.noticeFileBase(n)}.pdf`);
}

const mese = (label: string) => label.split(' – ').map((p) => p.split(' ')[0]).join('-');

/** Rette: avviso di pagamento da pagare (non è una fattura) e fatture emesse dopo il pagamento. */
export function Rette() {
  const { child, payNotices, invoices, newInvoices, markInvoicesSeen, unseenPayKids, markPayNoticesSeen } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  // jsPDF pronto prima del tocco: il download (o la condivisione su iPhone) parte subito.
  useEffect(() => { void import('@nestin/shared/invoicePdf').catch(() => {}); }, []);
  const [copied, setCopied] = useState<string | null>(null);
  const [dlErr, setDlErr] = useState<string | null>(null);
  /** Dati di chi fattura (beneficiario e IBAN): da Supabase se la famiglia ha fatto l'accesso, altrimenti quelli di esempio. */
  const { school } = useSchoolBilling();
  const today = realToday();
  const toPay = payNotices.filter((n) => n.status === 'sent');
  const paidWaiting = payNotices.filter((n) => n.status === 'paid');

  /** Aperta Rette, gli avvisi da pagare di questo bambino contano come visti: il pallino sulla barra in basso si spegne. */
  const unseenHere = unseenPayKids.includes(child.id);
  useEffect(() => { if (unseenHere) markPayNoticesSeen(); }, [unseenHere, child.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Tiene l'evidenza "Nuova" visibile qualche secondo, poi la segna come vista. */
  useEffect(() => {
    if (!newInvoices.length) return;
    const t = setTimeout(markInvoicesSeen, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newInvoices.join(',')]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setDlErr(null);
    try { await fn(); } catch (e) { setDlErr(downloadErrorText(e)); } finally { setBusy(null); }
  };
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 2000); } catch { /* il testo resta selezionabile */ }
  };
  const field = (key: string, label: string, value: string) => (
    <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className="label">{label}</span>
        <b style={{ wordBreak: 'break-word', userSelect: 'all' }}>{value}</b>
      </div>
      <button className="pbtn outline small-btn" style={{ width: 'auto', padding: '0 14px', fontSize: 14, flexShrink: 0 }} onClick={() => copy(key, value)}>
        {copied === key ? 'Copiato' : 'Copia'}
      </button>
    </div>
  );

  return (
    <>
      {dlErr && <div role="alert" className="card" style={{ background: 'var(--bad-bg)', color: 'var(--bad-fg)', fontSize: 15 }}>{dlErr}</div>}
      {toPay.map((n) => {
        const late = n.due < today;
        return (
          <div key={n.monthKey} className="pcard" style={{ padding: 18, gap: 10 }}>
            <div className="row between">
              <h2 style={{ fontSize: 21 }}>Retta di {mese(n.monthLabel)}</h2>
              <span className={`badge ${late ? 'bad' : 'warn'}`}>{late ? 'Scaduta' : 'Da pagare'}</span>
            </div>
            <div className="big" style={{ fontSize: 40 }}>{eur2(n.total)}</div>
            <div className="muted small">
              Scadenza {itDate(n.due)}
              {n.lines.length > 1 ? ` · ${n.lines.map((l) => (l.kind === 'retta' ? 'retta' : l.kind === 'bollo' ? 'bollo' : l.label ?? l.desc.split(' – ')[0])).join(' + ')}` : ''}
            </div>
            <div style={{ background: 'var(--line-soft)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="small"><b>Pagamento con bonifico</b> a {school.ragioneSociale}</span>
              {field(`iban-${n.monthKey}`, 'IBAN', school.iban)}
              {field(`causale-${n.monthKey}`, 'Causale', n.causale)}
            </div>
            <button className="pbtn outline" disabled={busy === n.monthKey} onClick={() => run(n.monthKey, () => downloadNotice(n, school))}>
              {busy === n.monthKey ? 'Preparo…' : "Scarica l'avviso di pagamento"}
            </button>
            <div className="muted small">L'avviso non è una fattura. La fattura arriva qui dopo che la scuola ha ricevuto il pagamento.</div>
          </div>
        );
      })}

      {paidWaiting.map((n) => (
        <div key={n.monthKey} className="pcard" style={{ padding: 18, gap: 8 }}>
          <div className="row between">
            <h2 style={{ fontSize: 21 }}>Retta di {mese(n.monthLabel)}</h2>
            <span className="badge ok">Pagata</span>
          </div>
          <div className="big" style={{ fontSize: 32 }}>{eur2(n.total)}</div>
          <div className="small">Pagamento ricevuto{n.paidOn ? ` il ${itDate(n.paidOn)}` : ''}. La fattura comparirà qui{n.paidOn ? ` entro venerdì ${itDate(invoiceDeadline(n.paidOn))}` : ' a breve'}.</div>
        </div>
      ))}

      {!toPay.length && !paidWaiting.length && (
        <div className="pcard" style={{ padding: 18, gap: 6 }}>
          <h2 style={{ fontSize: 21 }}>Rette</h2>
          <div className="badge ok" style={{ padding: 12, borderRadius: 12, fontSize: 14 }}>Nessun pagamento in sospeso.</div>
          <div className="muted small">Quando la scuola invia l'avviso del mese lo trovi qui, con importo, IBAN e causale.</div>
        </div>
      )}

      <div className="pcard" style={{ padding: 18, gap: 4 }}>
        <div className="label">Le tue fatture</div>
        {invoices.length === 0 && <div className="muted small">Nessuna fattura emessa.</div>}
        {invoices.map((inv) => {
          const isNew = newInvoices.includes(inv.monthKey);
          return (
            <div key={inv.number} className={`inv-row${isNew ? ' inv-new' : ''}`}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <b>{invoiceTitle(inv)}</b>
                <span className="muted small">n. {inv.number} · {eur2(inv.total)}</span>
                <span>
                  {isNew ? <span className="badge warn">Nuova</span> : inv.paidOn ? <span className="badge ok">Pagata</span> : null}
                </span>
              </div>
              <button className="pbtn outline" disabled={busy === inv.number} onClick={() => run(inv.number, () => downloadPdf(inv, school))} aria-label={`Scarica la fattura di ${inv.monthLabel}`}>
                {busy === inv.number ? 'Preparo…' : 'PDF'}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
