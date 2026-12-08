import { useEffect, useMemo, useState } from 'react';
import { SECTIONS, eur2, schoolIssues, downloadErrorText, type SchoolBilling } from '@nestin/shared';
import { useStore } from '../store';
import { usePerms } from '../permissions';
import { PagamentiInTranche, PrestazioniUnaTantum } from './PrestazioniUnaTantum';
import { parseFatturaXml } from '../importXml';
import { invoicesPayerIssues } from '../fatturaPaCheck';
import {
  BILLING_MONTHS, DEFAULT_COURSE_TEXT, DEFAULT_LINE_CODE, DEFAULT_MONTH, DEFAULT_RETTA_TEXT, SCHOOL_MONTHS, cap, fillText, visibleMonths, invoiceDeadline, itDate, monthOf, noticeKey, realToday,
  type BillState, type Invoice, type InvoiceLine, type PaymentNotice
} from '@nestin/shared';
/** Le librerie PDF/ZIP si caricano solo quando servono, per non appesantire l'app. */
const ex = () => import('../exporters');

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const small = { padding: '0 14px', fontSize: 14 } as const;

/** Data (AAAA-MM-GG) a Roma di un istante ISO. */
const romeDate = (iso: string): string => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
const ddmm = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const daysBetween = (from: string, to: string): number => {
  const t = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(to) - t(from)) / 86400000);
};
const giorni = (n: number): string => (n === 1 ? '1 giorno' : `${n} giorni`);
type Filter = 'tutte' | 'todo' | 'attesa' | 'pagate';

interface Row { kidId: number; name: string; parent?: string; sec: string; lines: InvoiceLine[]; total: number; state: BillState; notice?: PaymentNotice; inv?: Invoice }

/**
 * Fatturazione di P.E. Savona SRL: la fattura si emette solo DOPO l'incasso.
 * Per ogni mese: avviso di pagamento → pagato (anche in blocco) → fattura (entro il venerdì della settimana del pagamento).
 */
export function Fatturazione() {
  const {
    kids, courses, enrollments, school, setSchool, invoices, payNotices, billState, createNotices, setNoticesPaid, removeNotices,
    issueInvoices, lastInvoiceDate, cancelableInvoices, cancelInvoices, billLines, extras, plans, payers
  } = useStore();
  const { superuser } = usePerms();
  // Librerie PDF/XML/ZIP pronte prima del click: il download parte subito.
  useEffect(() => { void ex().catch(() => {}); }, []);
  // Importare famiglie da una fattura XML del gestionale è riservato al superuser.
  const today = realToday();
  const [monthKey, setMonthKey] = useState(DEFAULT_MONTH);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSchool, setShowSchool] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [filter, setFilter] = useState<Filter>('tutte');
  const [paidOn, setPaidOn] = useState(today);
  const [invDate, setInvDate] = useState(today);
  const [exportDate, setExportDate] = useState('tutte');
  const month = monthOf(monthKey);
  /** Dal mese in corso in avanti; i mesi passati solo se hanno avvisi o fatture. */
  const monthChoices = useMemo(() => {
    const vis = visibleMonths(BILLING_MONTHS, (k) => !!invoices[k]?.length || Object.keys(payNotices).some((n) => n.startsWith(`${k}:`)));
    return vis.some((m) => m.key === monthKey) ? vis : [...vis, monthOf(monthKey)].sort((a, b) => a.key.localeCompare(b.key));
  }, [invoices, payNotices, monthKey]);
  const issued = invoices[monthKey] ?? [];
  const issues = schoolIssues(school);
  const openSchool = () => {
    setShowSchool(true);
    setTimeout(() => document.getElementById('dati-fattura')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  /** Una riga per bambino: fattura emessa, avviso (inviato/pagato) o anteprima di quello da inviare. */
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = kids.map((k) => {
      const inv = issued.find((i) => i.kidId === k.id);
      const notice = payNotices[noticeKey(monthKey, k.id)];
      const state = billState(monthKey, k.id);
      const parent = (inv?.payer?.name || notice?.payer?.name || payers[k.id]?.name || '').trim() || undefined;
      if (inv) return { kidId: k.id, name: k.name, parent, sec: k.sec, lines: inv.lines, total: inv.total, state, notice, inv };
      if (notice) return { kidId: k.id, name: k.name, parent, sec: k.sec, lines: notice.lines, total: notice.total, state, notice };
      const b = billLines(monthKey, k.id);
      return { kidId: k.id, name: k.name, parent, sec: k.sec, lines: b.lines, total: b.total, state };
    });
    // Fatture di bambini non più in elenco: restano visibili.
    for (const inv of issued) if (!out.some((r) => r.kidId === inv.kidId)) out.push({ kidId: inv.kidId, name: inv.kidName, parent: inv.payer?.name || undefined, sec: inv.sec, lines: inv.lines, total: inv.total, state: 'invoiced', inv });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kids, issued, payNotices, monthKey, enrollments, courses, school, month.label, billState, extras, plans, payers]);

  const of = (st: BillState) => rows.filter((r) => r.state === st && r.total > 0);
  const todo = of('todo'), sent = of('sent'), paid = of('paid'), done = of('invoiced');
  const deadlines = paid.map((r) => r.notice?.paidOn).filter(Boolean).map((d) => invoiceDeadline(d!)).sort();
  const nextDeadline = deadlines[0];
  const lastDate = lastInvoiceDate(Number(invDate.slice(0, 4)));
  const selRows = rows.filter((r) => sel.includes(r.kidId));
  const selIn = (st: BillState) => selRows.filter((r) => r.state === st);
  const allNotices = rows.filter((r) => r.notice && r.state !== 'invoiced').map((r) => r.notice!);
  const cancelable = cancelableInvoices(monthKey);
  const exportDates = [...new Set(issued.map((i) => i.date))].sort();
  const exportList = exportDate === 'tutte' ? issued : issued.filter((i) => i.date === exportDate);
  const payerWarn = useMemo(() => invoicesPayerIssues(exportList), [exportList]);
  const exportSlug = exportDate === 'tutte' ? monthKey : `${monthKey}_emesse_${exportDate}`;

  const run = async (label: string, fn: () => Promise<string | null | void> | string | null | void, ok?: string) => {
    setBusy(label);
    setMsg(null);
    try {
      const err = await fn();
      if (err) setMsg({ ok: false, text: err });
      else if (ok) { setMsg({ ok: true, text: ok }); setSel([]); }
    } catch (e) {
      setMsg({ ok: false, text: downloadErrorText(e) });
    } finally { setBusy(null); }
  };
  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const pick = (st: BillState | 'all' | 'none') => setSel(st === 'none' ? [] : rows.filter((r) => r.total > 0 && (st === 'all' || r.state === st)).map((r) => r.kidId));
  const noticePdf = async (list: PaymentNotice[], name: string) => { const e = await ex(); await e.download(e.noticesPdf(list, school), name); };

  // Contatori del mese: avvisate = con avviso (anche già pagate/fatturate), pagate = bonifico arrivato.
  const avvisate = rows.filter((r) => r.notice || r.state === 'invoiced');
  const pagate = rows.filter((r) => r.state === 'paid' || r.state === 'invoiced');
  const inAttesa = rows.filter((r) => r.state === 'sent');
  const scaduti = inAttesa.filter((r) => r.notice && r.notice.due < today);
  const shown = filter === 'tutte' ? rows
    : filter === 'todo' ? rows.filter((r) => r.state === 'todo' && r.total > 0)
    : filter === 'pagate' ? pagate
    // In attesa di bonifico: prima chi aspetta da più tempo.
    : [...inAttesa].sort((a, b) => (a.notice?.sentAt ?? '').localeCompare(b.notice?.sentAt ?? ''));
  /** Stato a colpo d'occhio: Da avvisare (grigio) · Avvisata il gg/mm (giallo, rosso se scaduta) · Pagata il gg/mm (verde) · fatturata (blu). */
  const statusOf = (r: Row): { label: string; cls: string } | null => {
    const n = r.notice;
    if (r.state === 'invoiced') return { label: n?.paidOn ? `Pagata il ${ddmm(n.paidOn)} · fatturata` : 'Fattura emessa', cls: 'info' };
    if (r.state === 'paid') return { label: n?.paidOn ? `Pagata il ${ddmm(n.paidOn)}` : 'Pagata', cls: 'ok' };
    if (r.state === 'sent') return { label: n ? `Avvisata il ${ddmm(romeDate(n.sentAt))}` : 'Avvisata', cls: n && n.due < today ? 'bad' : 'warn' };
    return r.total > 0 ? { label: 'Da avvisare', cls: 'navy-soft' } : null;
  };
  const filters: { id: Filter; label: string; n: number }[] = [
    { id: 'tutte', label: 'Tutte', n: rows.length },
    { id: 'todo', label: 'Da avvisare', n: todo.length },
    { id: 'attesa', label: 'In attesa di bonifico', n: inAttesa.length },
    { id: 'pagate', label: 'Pagate', n: pagate.length }
  ];

  const cols = '36px minmax(0,2.4fr) minmax(0,2.4fr) minmax(0,1fr) minmax(0,2fr) minmax(0,1.6fr)';

  return (
    <section className="stack">
      {superuser && <ImportCard />}
      <div className="card" style={{ padding: '18px 24px' }}>
        <div className="row between wrap">
          <label className="row" style={{ gap: 10, fontWeight: 700 }}>
            Mese
            <select className="input" style={{ width: 'auto' }} value={monthKey} onChange={(e) => { setMonthKey(e.target.value); setSel([]); setMsg(null); setExportDate('tutte'); setFilter('tutte'); }}>
              {monthChoices.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}{invoices[m.key]?.length ? ` · ${invoices[m.key].length} fatture` : ''}</option>)}
            </select>
          </label>
          <span className="muted small">1. Avviso di pagamento → 2. Pagato → 3. Fattura, entro il venerdì della settimana del pagamento.</span>
        </div>
        <div className="muted small">
          P.E. Savona SRL emette la fattura solo dopo l'incasso. L'avviso non è una fattura: è la richiesta di pagamento con importo, causale, scadenza ({school.dueDay} del mese) e IBAN.
          Le famiglie lo vedono anche in NestApp, sezione Rette.
        </div>
      </div>

      <div className="grid4">
        <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => pick('todo')}>
          <div className="label">Da avvisare</div><div className="big" style={{ fontSize: 32 }}>{todo.length}</div>
          <div className="muted small">{eur2(sum(todo.map((r) => r.total)))}</div>
        </button>
        <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => pick('sent')}>
          <div className="label">Avviso inviato</div><div className="big" style={{ fontSize: 32 }}>{sent.length}</div>
          <div className="muted small">{eur2(sum(sent.map((r) => r.total)))} da incassare{sent.some((r) => r.notice && r.notice.due < today) ? ` · ${sent.filter((r) => r.notice && r.notice.due < today).length} scaduti` : ''}</div>
        </button>
        <button className="card sun" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => pick('paid')}>
          <div className="label" style={{ color: 'var(--warn-fg)' }}>Pagati, fattura da emettere</div><div className="big" style={{ fontSize: 32 }}>{paid.length}</div>
          <div className="small" style={{ color: 'var(--warn-fg)' }}>{eur2(sum(paid.map((r) => r.total)))}{nextDeadline ? ` · entro ven ${itDate(nextDeadline)}` : ''}</div>
        </button>
        <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => pick('invoiced')}>
          <div className="label">Fatture emesse</div><div className="big" style={{ fontSize: 32 }}>{done.length}</div>
          <div className="muted small">{eur2(sum(done.map((r) => r.total)))}</div>
        </button>
      </div>

      <div className="card">
        <h2>Avvisi di pagamento di {month.label}</h2>
        <div className="row wrap" style={{ gap: 10 }}>
          {todo.length > 0 && (
            <button className="btn primary" disabled={!!busy} onClick={() => run('create', () => createNotices(monthKey, todo.map((r) => r.kidId)), `Creati ${todo.length} avvisi di ${month.label}: scaricali qui sotto per mandarli, le famiglie li vedono anche in NestApp.`)}>
              {busy === 'create' ? 'Creo…' : `Crea ${todo.length} avvisi da inviare`}
            </button>
          )}
          <button className="btn outline" disabled={!!busy || !allNotices.length} onClick={() => run('npdf', () => noticePdf(allNotices, `Avvisi_pagamento_${monthKey}.pdf`))}>
            {busy === 'npdf' ? 'Preparo…' : `PDF unico (${allNotices.length})`}
          </button>
          <button className="btn outline" disabled={!!busy || !allNotices.length} onClick={() => run('nzip', async () => { const e = await ex(); await e.download(await e.noticesPdfZip(allNotices, school), `Avvisi_pagamento_${monthKey}_PDF.zip`); })}>
            {busy === 'nzip' ? 'Preparo…' : 'ZIP, un PDF per famiglia'}
          </button>
        </div>
        <div className="muted small">I PDF contengono gli avvisi ancora da fatturare (inviati o pagati). Importi, bollo ed esenzione sono gli stessi della fattura che verrà emessa.</div>
      </div>

      {paid.length > 0 && (
        <div className="card" style={{ background: 'var(--warn-bg)' }}>
          <h2>Emetti le fatture di chi ha pagato</h2>
          <div className="row wrap" style={{ gap: 12 }}>
            <label className="row" style={{ gap: 8, fontWeight: 700 }}>
              Data fattura
              <input className="input" type="date" style={{ width: 'auto' }} value={invDate} min={lastDate || undefined} onChange={(e) => setInvDate(e.target.value || today)} />
            </label>
            <button className="btn primary" disabled={!!busy} onClick={() => run('issue', () => issueInvoices(monthKey, paid.map((r) => r.kidId), invDate), `Emesse ${paid.length} fatture di ${month.label}. Scarica l'XML per il Portale Azienda qui sotto.`)}>
              {busy === 'issue' ? 'Emetto…' : `Emetti ${paid.length} fatture (${eur2(sum(paid.map((r) => r.total)))})`}
            </button>
          </div>
          <div className="small" style={{ color: 'var(--warn-fg)' }}>
            Solo per le famiglie con pagamento registrato. Numerazione dal n. {Math.max(1, school.firstNumber)}{school.numSuffix} in poi, di seguito all'ultima emessa{lastDate ? ` (ultima data ${itDate(lastDate)})` : ''}.
            {nextDeadline && nextDeadline < today ? ' Attenzione: alcune sono oltre il venerdì della settimana del pagamento.' : ''}
          </div>
        </div>
      )}

      {msg && <div className="small" style={{ padding: '10px 14px', borderRadius: 12, background: msg.ok ? 'var(--ok-bg)' : 'var(--bad-bg)', color: msg.ok ? 'var(--ok-fg)' : 'var(--bad-fg)' }}>{msg.text}</div>}

      <div className="card">
        <div className="row between wrap">
          <div className="stack" style={{ gap: 4 }}>
            <h2>Famiglie di {month.label}</h2>
            <div className="row wrap" style={{ gap: 8, fontWeight: 700 }} aria-label="Riepilogo del mese">
              <span className="badge warn">{avvisate.length} avvisate</span>
              <span className="badge ok">{pagate.length} pagate</span>
              <span className={`badge ${scaduti.length ? 'bad' : 'navy-soft'}`}>{inAttesa.length} in attesa{scaduti.length ? ` · ${scaduti.length} scadut${scaduti.length === 1 ? 'o' : 'i'}` : ''}</span>
            </div>
          </div>
          <div className="row wrap small" style={{ gap: 6 }}>
            <span className="muted">Seleziona:</span>
            <button className="btn ghost" style={small} onClick={() => pick('sent')}>avvisati</button>
            <button className="btn ghost" style={small} onClick={() => pick('paid')}>pagati</button>
            <button className="btn ghost" style={small} onClick={() => pick('all')}>tutti</button>
            <button className="btn ghost" style={small} onClick={() => pick('none')}>nessuno</button>
          </div>
        </div>
        <div className="ws-chips" role="tablist" aria-label="Filtra le famiglie">
          {filters.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={`chip${filter === f.id ? ' on' : ''}`} onClick={() => { setFilter(f.id); setSel([]); }}>
              {f.label} <span className="muted">{f.n}</span>
            </button>
          ))}
        </div>
        {sel.length > 0 && (
          <div className="row wrap" style={{ gap: 10, padding: '12px 14px', borderRadius: 12, background: 'var(--cream)' }}>
            <b>{sel.length} selezionate</b>
            {selIn('sent').length > 0 && (
              <>
                <label className="row small" style={{ gap: 6 }}>Pagato il <input className="input" type="date" style={{ width: 'auto' }} value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value || today)} /></label>
                <button className="btn primary" style={small} disabled={!!busy} onClick={() => run('paid', () => setNoticesPaid(monthKey, selIn('sent').map((r) => r.kidId), paidOn), `Segnati pagati: ${selIn('sent').length}. Ora puoi emettere le fatture.`)}>
                  Segna pagati ({selIn('sent').length})
                </button>
              </>
            )}
            {selIn('todo').some((r) => r.total > 0) && (
              <button className="btn outline" style={small} disabled={!!busy} onClick={() => run('create', () => createNotices(monthKey, selIn('todo').map((r) => r.kidId)), 'Avvisi creati.')}>Crea avvisi ({selIn('todo').filter((r) => r.total > 0).length})</button>
            )}
            {selIn('paid').length > 0 && (
              <button className="btn primary" style={small} disabled={!!busy} onClick={() => run('issue', () => issueInvoices(monthKey, selIn('paid').map((r) => r.kidId), invDate), `Emesse ${selIn('paid').length} fatture.`)}>Emetti fatture ({selIn('paid').length})</button>
            )}
            {selRows.some((r) => r.notice && r.state !== 'invoiced') && (
              <button className="btn outline" style={small} disabled={!!busy} onClick={() => run('selpdf', () => noticePdf(selRows.filter((r) => r.notice && r.state !== 'invoiced').map((r) => r.notice!), `Avvisi_pagamento_${monthKey}_selezione.pdf`))}>Avvisi PDF</button>
            )}
            {selIn('paid').length > 0 && (
              <button className="btn ghost" style={small} disabled={!!busy} onClick={() => run('unpaid', () => setNoticesPaid(monthKey, selIn('paid').map((r) => r.kidId), null), 'Tornati ad avviso inviato.')}>Non pagati</button>
            )}
            {selIn('sent').length > 0 && (
              <button className="btn ghost" style={{ ...small, color: 'var(--bad-fg)' }} disabled={!!busy} onClick={() => run('remove', () => removeNotices(monthKey, selIn('sent').map((r) => r.kidId)), 'Avvisi tolti: puoi ricrearli con gli importi aggiornati.')}>Togli avvisi</button>
            )}
          </div>
        )}
        <div className="table-head" style={{ gridTemplateColumns: cols }}><span /><span>Famiglia</span><span>Voci</span><span>Importo</span><span>Stato</span><span /></div>
        {!shown.length && <div className="muted small" style={{ padding: '14px 0' }}>{filter === 'attesa' ? 'Nessuna famiglia in attesa di bonifico.' : 'Nessuna famiglia in questo elenco.'}</div>}
        {shown.map((r) => {
          const n = r.notice;
          const late = r.state === 'sent' && n && n.due < today;
          const deadline = r.state === 'paid' && n?.paidOn ? invoiceDeadline(n.paidOn) : null;
          const st = statusOf(r);
          const dim = r.total > 0 ? 1 : 0.55;
          return (
            <div key={r.kidId} className="table-row" style={{ gridTemplateColumns: cols }}>
              <span>{r.total > 0 && <input type="checkbox" aria-label={`Seleziona ${r.name}`} checked={sel.includes(r.kidId)} onChange={() => toggle(r.kidId)} style={{ width: 20, height: 20 }} />}</span>
              {/* I nomi restano sempre ben leggibili, anche nelle righe senza importo. */}
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                <b>{r.name}</b>
                <span className="small">{r.parent ? <>Genitore: <b>{r.parent}</b></> : <span className="muted">Genitore non inserito</span>}</span>
                <span className="muted small">{SECTIONS[r.sec as keyof typeof SECTIONS]?.name ?? r.sec}{r.inv ? ` · n. ${r.inv.number} del ${itDate(r.inv.date)}` : ''}</span>
              </span>
              <span className="small" style={{ opacity: dim }}>{r.lines.length ? r.lines.map((l) => (l.kind === 'retta' ? 'Retta' : l.kind === 'bollo' ? 'Bollo' : l.label ?? l.desc.split(' – ')[0])).join(', ') : <span className="muted">Niente da pagare</span>}</span>
              <b style={{ opacity: dim }}>{eur2(r.total)}</b>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
                {st ? <span className={`badge ${st.cls}`}>{st.label}</span> : <span className="muted small">Niente da pagare</span>}
                {r.state === 'sent' && n && (
                  <span className="small" style={{ color: late ? 'var(--bad-fg)' : 'var(--muted)', fontWeight: late ? 700 : 400 }}>
                    {daysBetween(romeDate(n.sentAt), today) > 0 ? `In attesa da ${giorni(daysBetween(romeDate(n.sentAt), today))}` : 'Avvisata oggi'}
                    {late ? ` · scaduta il ${itDate(n.due)} (${giorni(daysBetween(n.due, today))} fa)` : ` · scadenza ${itDate(n.due)}`}
                    {n.remindedAt ? ' · promemoria inviato' : ''}
                  </span>
                )}
                {r.state === 'paid' && n?.paidOn && <span className="small" style={{ color: deadline && deadline < today ? 'var(--bad-fg)' : 'var(--muted)' }}>Fattura entro ven {itDate(deadline!)}</span>}
              </span>
              <span className="row" style={{ gap: 6, justifySelf: 'end', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {r.state === 'todo' && r.total > 0 && <button className="btn outline" style={small} disabled={!!busy} onClick={() => run('one', () => createNotices(monthKey, [r.kidId]))}>Crea avviso</button>}
                {(r.state === 'sent' || r.state === 'paid') && n && <button className="btn outline" style={small} onClick={() => run('one', async () => { const e = await ex(); await e.download(e.noticesPdf([n], school), `${e.noticeFileBase(n)}.pdf`); })}>Avviso</button>}
                {r.state === 'sent' && <button className="btn primary" style={small} disabled={!!busy} onClick={() => run('one', () => setNoticesPaid(monthKey, [r.kidId], paidOn))} title={`Segna pagato il ${itDate(paidOn)}`}>Pagato</button>}
                {r.state === 'paid' && <button className="btn primary" style={small} disabled={!!busy} onClick={() => run('one', () => issueInvoices(monthKey, [r.kidId], invDate))}>Emetti fattura</button>}
                {r.inv && (
                  <>
                    <button className="btn outline" style={small} onClick={() => run('one', async () => { const e = await ex(); await e.download(e.invoicesPdf([r.inv!], school), `${e.fileBase(r.inv!)}.pdf`); })}>PDF</button>
                    <button className="btn outline" style={small} title="File XML FatturaPA per il gestionale" onClick={() => run('one', async () => { const e = await ex(); await e.download(new Blob([e.fatturaPaXml(r.inv!, school)], { type: 'application/xml' }), e.xmlFileName(r.inv!, school)); })}>XML</button>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {issued.length > 0 && (
        <div className="card">
          <div className="row between wrap">
            <h2>Scarica le fatture di {month.label}</h2>
            {exportDates.length > 1 && (
              <label className="row small" style={{ gap: 8, fontWeight: 700 }}>
                Quali
                <select className="input" style={{ width: 'auto' }} value={exportDate} onChange={(e) => setExportDate(e.target.value)}>
                  <option value="tutte">Tutte del mese ({issued.length})</option>
                  {exportDates.map((d) => <option key={d} value={d}>Emesse il {itDate(d)} ({issued.filter((i) => i.date === d).length})</option>)}
                </select>
              </label>
            )}
          </div>
          {msg && !msg.ok && <div role="alert" className="small" style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--bad-bg)', color: 'var(--bad-fg)' }}>{msg.text}</div>}
          <div className="xml-import">
            <div className="stack" style={{ gap: 6 }}>
              <b style={{ fontSize: 18 }}>Fatture elettroniche per il gestionale (Portale Azienda)</b>
              <span className="small">
                {exportList.length} file XML FatturaPA, uno per fattura, tipo documento <b>TD01</b>, nome file nel formato richiesto
                (<code>IT{school.piva}_…xml</code>). Si caricano in “Importazione documenti di vendita emessi”. Per non importare due volte la stessa fattura scegli in alto solo quelle emesse in un giorno.
              </span>
            </div>
            {issues.length > 0 && (
              <div className="xml-warn small">
                <b>Prima dell'import completa i dati di chi emette le fatture:</b>
                <ul>{issues.map((i) => <li key={i}>{i}</li>)}</ul>
                <button className="btn outline" style={{ fontSize: 14, padding: '0 14px' }} onClick={openSchool}>Completa i dati</button>
              </div>
            )}
            {payerWarn.length > 0 && (
              <div className="xml-warn small">
                <b>Lo SdI scarterebbe queste fatture: i dati dell'intestatario sono incompleti o sbagliati.</b>
                <ul>{payerWarn.slice(0, 8).map((i) => <li key={i}>{i}</li>)}</ul>
                {payerWarn.length > 8 && <div>…e altre {payerWarn.length - 8}.</div>}
                <div>Si completano in Bambini → scheda del bambino → Modifica dati → Intestatario fattura. Le fatture già emesse conservano i dati di quel momento: se sono di oggi, annullatele e riemettetele.</div>
              </div>
            )}
            <div className="row wrap" style={{ gap: 10 }}>
              <button className="btn primary" disabled={!!busy} onClick={() => run('xml', async () => { const e = await ex(); await e.download(await e.invoicesXmlZip(exportList, school), `Fatture_${exportSlug}_XML.zip`); })}>
                {busy === 'xml' ? 'Preparo…' : 'Scarica XML per importazione'}
              </button>
              <span className="muted small">Un file ZIP. Per scaricare una sola fattura usa il pulsante XML nella sua riga.</span>
            </div>
            <ol className="small xml-steps">
              <li>Apri lo ZIP scaricato ed estrai i file (tasto destro → Estrai tutto).</li>
              <li>Nel Portale Azienda vai su <b>Importazione documenti di vendita emessi</b> e scegli Anno, Attività IVA e Sezionale delle rette.</li>
              <li>Seleziona tutti i file .xml (Ctrl+A) e trascinali nel riquadro “Trascina qui i file da importare”.</li>
              <li>Controlla che ogni riga sia in stato importato; da lì il portale le invia allo SdI e le conserva.</li>
            </ol>
          </div>
          <div className="export-grid">
            <div className="export">
              <b>PDF unico</b>
              <span className="muted small">Tutte le fatture in un file, una per pagina. Comodo da stampare.</span>
              <button className="btn primary" disabled={!!busy} onClick={() => run('pdf', async () => { const e = await ex(); await e.download(e.invoicesPdf(exportList, school), `Fatture_${exportSlug}.pdf`); })}>{busy === 'pdf' ? 'Preparo…' : 'Scarica PDF'}</button>
            </div>
            <div className="export">
              <b>PDF separati</b>
              <span className="muted small">Un PDF per famiglia in un file ZIP, da inviare via email o in NestApp.</span>
              <button className="btn outline" disabled={!!busy} onClick={() => run('zip', async () => { const e = await ex(); await e.download(await e.invoicesPdfZip(exportList, school), `Fatture_${exportSlug}_PDF.zip`); })}>{busy === 'zip' ? 'Preparo…' : 'Scarica ZIP'}</button>
            </div>
            <div className="export">
              <b>CSV per gestionale</b>
              <span className="muted small">Una riga per voce di fattura, separatore ";". Si importa in SAP, TeamSystem, Zucchetti o Excel.</span>
              <button className="btn outline" disabled={!!busy} onClick={() => run('csv', async () => { const e = await ex(); await e.download(e.invoicesCsv(exportList, school), `Fatture_${exportSlug}.csv`); })}>Scarica CSV</button>
            </div>
          </div>
          {cancelable.length > 0 && (
            <div className="row wrap small" style={{ gap: 8 }}>
              <span className="muted">Hai sbagliato qualcosa? Le fatture emesse oggi, se sono le ultime numerate, si possono annullare: tornano “pagato, fattura da emettere”.</span>
              <button className="btn ghost" style={{ color: 'var(--bad-fg)', fontSize: 14 }} disabled={!!busy} onClick={() => run('cancel', () => cancelInvoices(monthKey), 'Fatture annullate.')}>Annulla le {cancelable.length} fatture emesse oggi</button>
            </div>
          )}
        </div>
      )}

      <PrestazioniUnaTantum />
      <PagamentiInTranche />

      <div className="card" id="dati-fattura">
        <div className="row between wrap">
          <div>
            <h2>Chi emette le fatture</h2>
            <div className="muted small">{school.ragioneSociale} · P. IVA {school.piva} · {school.address}, {school.cap} {school.city} ({school.prov}){issues.length ? ' · da completare' : ''}</div>
          </div>
          <button className="btn outline" onClick={() => setShowSchool((v) => !v)}>{showSchool ? 'Chiudi' : 'Modifica'}</button>
        </div>
        {showSchool && <SchoolForm value={school} onChange={setSchool} locked={Object.keys(invoices).length > 0} />}
        <div className="muted small">
          Rette e corsi sono fatturati esenti IVA (art. 10 DPR 633/72), come nelle fatture già emesse dal gestionale. Sopra € 77,47 si applica il bollo virtuale da 2 €.
          I dati del genitore intestatario (nome, codice fiscale, indirizzo) si inseriscono in Bambini → scheda del bambino → Modifica dati.
        </div>
      </div>
    </section>
  );
}

function SchoolForm({ value, onChange, locked }: { value: SchoolBilling; onChange: (s: SchoolBilling) => void; locked: boolean }) {
  const field = (key: keyof SchoolBilling, label: string) => (
    <label key={key}>
      <span className="label">{label}</span>
      <input className="input" value={String(value[key] ?? '')} onChange={(e) => onChange({ ...value, [key]: key === 'dueDay' ? Math.min(28, Math.max(1, Number(e.target.value) || 1)) : key === 'firstNumber' ? Math.max(1, Math.floor(Number(e.target.value)) || 1) : e.target.value })} />
    </label>
  );
  return (
    <div className="course-form">
      {locked && <div className="small" style={{ gridColumn: '1 / -1', color: 'var(--warn-fg)' }}>Le modifiche valgono per i mesi non ancora fatturati.</div>}
      {field('ragioneSociale', 'Ragione sociale')}
      {field('piva', 'Partita IVA')}
      {field('cf', 'Codice fiscale')}
      {field('iban', 'IBAN')}
      {field('address', 'Indirizzo sede legale')}
      {field('cap', 'CAP')}
      {field('city', 'Comune')}
      {field('prov', 'Provincia')}
      {field('dueDay', 'Giorno di scadenza')}
      {field('firstNumber', 'Primo numero fattura da usare')}
      {field('numSuffix', 'Sezionale dopo il numero (es. /00)')}
      <div className="muted small" style={{ gridColumn: '1 / -1' }}>
        Esempio: {value.firstNumber}{value.numSuffix}. Nell'XML va solo il numero ({value.firstNumber}): il sezionale lo aggiunge il portale quando scegli Sezionale all'import. Se nello stesso sezionale del gestionale emetti anche altre fatture, metti qui il numero successivo all'ultima emessa
        (es. dopo la 1225/00 scrivi 1226), oppure usa un sezionale dedicato alle rette. NestIN continua sempre dall'ultimo numero che ha già usato.
      </div>
      <label style={{ gridColumn: '1 / -1' }}>
        <span className="label">Testo della retta in fattura</span>
        <input className="input" value={value.rettaText ?? DEFAULT_RETTA_TEXT} placeholder={DEFAULT_RETTA_TEXT} onChange={(e) => onChange({ ...value, rettaText: e.target.value })} />
      </label>
      <label style={{ gridColumn: '1 / -1' }}>
        <span className="label">Testo di ogni corso in fattura</span>
        <input className="input" value={value.courseText ?? DEFAULT_COURSE_TEXT} placeholder={DEFAULT_COURSE_TEXT} onChange={(e) => onChange({ ...value, courseText: e.target.value })} />
      </label>
      <div className="muted small" style={{ gridColumn: '1 / -1' }}>
        Puoi usare {'{nome}'} (nome del corso), {'{mese}'}, {'{anno}'}, {'{annoscolastico}'} (es. 26/27), {'{sezione}'} e {'{bambino}'}. In fattura i testi sono scritti in maiuscolo, come nel gestionale. Con novembre:
        “{fillText(value.courseText || DEFAULT_COURSE_TEXT, ['2026-11'], { nome: "Corso Pingu's" })}”, “{fillText(value.rettaText || DEFAULT_RETTA_TEXT, ['2026-11'], { sezione: 'Farm' })}”.
        Per “Corso Pingu's, saldo mese di novembre” scrivi: {'{nome}'}, saldo mese di {'{mese}'}. Valgono per gli avvisi e le fatture ancora da fare.
      </div>
      <label>
        <span className="label">Codice sopra ogni riga</span>
        <input className="input" value={value.lineCode ?? DEFAULT_LINE_CODE} placeholder={DEFAULT_LINE_CODE} onChange={(e) => onChange({ ...value, lineCode: e.target.value })} />
      </label>
      <label>
        <span className="label">Modalità di pagamento</span>
        <input className="input" value={value.payMethod ?? 'Bonifico'} placeholder="Bonifico" onChange={(e) => onChange({ ...value, payMethod: e.target.value })} />
      </label>
      <label>
        <span className="label">Pagamento presso (facoltativo)</span>
        <input className="input" value={value.payAt ?? ''} onChange={(e) => onChange({ ...value, payAt: e.target.value })} />
      </label>
      <label style={{ gridColumn: '1 / -1' }}>
        <span className="label">Piè di pagina della fattura (sedi, una per riga)</span>
        <textarea className="input" rows={2} value={value.footerText ?? ''} onChange={(e) => onChange({ ...value, footerText: e.target.value })} />
      </label>
      <label className="flagchk" style={{ alignSelf: 'end' }}>
        <input type="checkbox" checked={value.bolloToFamily} onChange={(e) => onChange({ ...value, bolloToFamily: e.target.checked })} />
        Bollo a carico della famiglia
      </label>
    </div>
  );
}

/** Crea famiglia e prestazioni leggendo una fattura XML già emessa con il gestionale. */
function ImportCard() {
  const { importInvoice, importedKidIds, removeImported, kids, payers, enrollments, courses } = useStore();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = parseFatturaXml(await f.text());
      const r = await importInvoice(data);
      setMsg({ ok: true, text: `${r.existing ? 'Famiglia già presente' : 'Aggiunta la famiglia'} ${data.payer.name} (CF ${data.payer.cf}) con ${r.courses.map((c) => `${c.name} ${eur2(c.price)}/mese`).join(', ')}. Ora crea il suo avviso di pagamento: avrà solo la prestazione, senza retta. La fattura si emette dopo il pagamento.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'File non valido.' });
    }
  };
  const imported = kids.filter((k) => importedKidIds.includes(k.id));
  return (
    <div className="card">
      <div className="row between wrap">
        <div>
          <h2>Aggiungi famiglia da una fattura del gestionale</h2>
          <div className="muted small">Carica l'XML di una fattura già emessa: NestIN crea l'anagrafica del cliente e la prestazione con il suo prezzo. I dati vengono salvati su Supabase.</div>
        </div>
        <label className="btn outline" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
          Carica fattura XML
          <input type="file" accept=".xml,text/xml,application/xml" style={{ display: 'none' }} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {msg && <div className="small" style={{ padding: '10px 14px', borderRadius: 12, background: msg.ok ? 'var(--ok-bg, #D9EFE2)' : 'var(--bad-bg, #FBE3E0)', color: msg.ok ? 'var(--ok-fg, #1E5B3E)' : 'var(--bad-fg, #8A2A1E)' }}>{msg.text}</div>}
      {imported.map((k) => (
        <div key={k.id} className="row between wrap small" style={{ gap: 8 }}>
          <span><b>{k.name}</b> · CF {payers[k.id]?.cf} · {payers[k.id]?.address}, {payers[k.id]?.cap} {payers[k.id]?.city} ({payers[k.id]?.prov}) · {(enrollments[k.id] ?? []).map((id) => courses.find((c) => c.id === id)?.name).filter(Boolean).join(', ')}</span>
          <button className="btn ghost" style={{ fontSize: 14, color: 'var(--bad-fg)' }} onClick={() => void removeImported(k.id)}>Rimuovi</button>
        </div>
      ))}
    </div>
  );
}
