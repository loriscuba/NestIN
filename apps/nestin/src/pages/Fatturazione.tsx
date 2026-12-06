import { useMemo, useState } from 'react';
import { SECTIONS, eur2, lastName, schoolIssues, type SchoolBilling } from '@nestin/shared';
import { useStore } from '../store';
import { parseFatturaXml } from '../importXml';
import { BILLING_MONTHS, BOLLO_THRESHOLD, DEFAULT_COURSE_TEXT, DEFAULT_MONTH, DEFAULT_RETTA_TEXT, cap, fillText, invoiceTitle, itDate, monthOf, type Invoice } from '@nestin/shared';
import { PagamentiInTranche, PrestazioniUnaTantum } from './PrestazioniUnaTantum';
/** Le librerie PDF/ZIP si caricano solo quando servono, per non appesantire l'app. */
const ex = () => import('../exporters');

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function Fatturazione() {
  const { kids, courses, enrollments, school, setSchool, invoices, generateInvoices, cancelInvoices, canCancel, previewInvoices, extras, plans, payers } = useStore();
  const [monthKey, setMonthKey] = useState(DEFAULT_MONTH);
  const [busy, setBusy] = useState<string | null>(null);
  const [showSchool, setShowSchool] = useState(false);
  const month = monthOf(monthKey);
  const issued = invoices[monthKey];
  const slug = monthKey;
  const issues = schoolIssues(school);
  const openSchool = () => {
    setShowSchool(true);
    setTimeout(() => document.getElementById('dati-fattura')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  /** Anteprima se il mese non è ancora fatturato, altrimenti le fatture emesse. */
  const rows = useMemo(() => {
    const list: Invoice[] = issued ?? previewInvoices(monthKey);
    return list.map((inv) => ({ key: `${inv.seq}`, kidId: inv.kidId, name: inv.kidName, sec: inv.sec, lines: inv.lines, total: inv.total, preview: inv, inv: issued ? inv : undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issued, monthKey, kids, enrollments, courses, school, extras, plans, payers, invoices]);
  const kidsBilled = new Set(rows.map((r) => r.kidId)).size;

  const by = (kind: string) => sum(rows.flatMap((r) => r.lines.filter((l) => l.kind === kind).map((l) => l.amount)));
  const totRette = by('retta');
  const totCorsi = by('corso') + by('extra');
  const totBollo = by('bollo');
  const totale = sum(rows.map((r) => r.total));

  const run = async (label: string, fn: () => Promise<void> | void) => {
    setBusy(label);
    try { await fn(); } finally { setBusy(null); }
  };

  const cols = 'minmax(0,2.6fr) minmax(0,1fr) minmax(0,2.4fr) minmax(0,0.8fr) minmax(0,1.1fr) minmax(0,1.3fr)';

  return (
    <section className="stack">
      <ImportCard />
      <div className="card" style={{ padding: '18px 24px' }}>
        <div className="row between wrap">
          <label className="row" style={{ gap: 10, fontWeight: 700 }}>
            Mese da fatturare
            <select className="input" style={{ width: 'auto' }} value={monthKey} onChange={(e) => setMonthKey(e.target.value)}>
              {BILLING_MONTHS.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}{invoices[m.key] ? ' · emesse' : ''}</option>)}
            </select>
          </label>
          {!issued && (
            <button className="btn primary" disabled={rows.length === 0} onClick={() => generateInvoices(monthKey)}>
              Genera {rows.length} {rows.length === 1 ? 'fattura' : 'fatture'} di {month.label}
            </button>
          )}
          {issued && (
            <span className="badge ok" style={{ padding: '10px 16px', borderRadius: 12, fontSize: 14 }}>
              {issued.length} fatture emesse · n. {issued[0].number} – {issued[issued.length - 1].number}
            </span>
          )}
        </div>
        {!issued && <div className="muted small">Anteprima: retta della sezione, corsi assegnati e prestazioni una tantum del mese. Data fattura {itDate(`${monthKey}-01`)}, scadenza il {school.dueDay} del mese. Correggi i corsi nella pagina Corsi prima di generare.</div>}
      </div>

      <div className="grid4">
        <div className="card" style={{ padding: 22, gap: 4 }}><div className="label">Rette</div><div className="big" style={{ fontSize: 32 }}>{eur2(totRette)}</div><div className="muted small">{kidsBilled} bambini</div></div>
        <div className="card" style={{ padding: 22, gap: 4 }}><div className="label">Corsi e prestazioni</div><div className="big" style={{ fontSize: 32 }}>{eur2(totCorsi)}</div><div className="muted small">{new Set(rows.filter((r) => r.lines.some((l) => l.kind === 'corso' || l.kind === 'extra')).map((r) => r.kidId)).size} bambini · prestazioni {eur2(by('extra'))}</div></div>
        <div className="card" style={{ padding: 22, gap: 4 }}><div className="label">Bollo addebitato</div><div className="big" style={{ fontSize: 32 }}>{eur2(totBollo)}</div><div className="muted small">2 € sopra {eur2(BOLLO_THRESHOLD)}</div></div>
        <div className="card sun" style={{ padding: 22, gap: 4 }}><div className="label" style={{ color: 'var(--warn-fg)' }}>Totale da fatturare</div><div className="big" style={{ fontSize: 32 }}>{eur2(totale)}</div><div className="small" style={{ color: 'var(--warn-fg)' }}>{cap(month.label)}</div></div>
      </div>

      {issued && (
        <div className="card">
          <h2>Scarica le fatture di {month.label}</h2>
          <div className="xml-import">
            <div className="stack" style={{ gap: 6 }}>
              <b style={{ fontSize: 18 }}>Fatture elettroniche per il gestionale (Portale Azienda)</b>
              <span className="small">
                {issued.length} file XML FatturaPA, uno per fattura, tipo documento <b>TD01</b>, nome file nel formato richiesto
                ({issued.length ? <code>IT{school.piva}_…xml</code> : null}). Si caricano in “Importazione documenti di vendita emessi”.
              </span>
            </div>
            {issues.length > 0 && (
              <div className="xml-warn small">
                <b>Prima dell'import completa i dati di chi emette le fatture:</b>
                <ul>{issues.map((i) => <li key={i}>{i}</li>)}</ul>
                <button className="btn outline" style={{ fontSize: 14, padding: '0 14px' }} onClick={openSchool}>Completa i dati</button>
              </div>
            )}
            <div className="row wrap" style={{ gap: 10 }}>
              <button className="btn primary" disabled={!!busy} onClick={() => run('xml', async () => { const e = await ex(); e.download(await e.invoicesXmlZip(issued, school), `Fatture_${slug}_XML.zip`); })}>
                {busy === 'xml' ? 'Preparo…' : 'Scarica XML per importazione'}
              </button>
              <span className="muted small">Un file ZIP. Per scaricare una sola fattura usa il pulsante XML nella sua riga qui sotto.</span>
            </div>
            <ol className="small xml-steps">
              <li>Apri lo ZIP scaricato ed estrai i file (tasto destro → Estrai tutto).</li>
              <li>Nel Portale Azienda vai su <b>Importazione documenti di vendita emessi</b> e scegli Anno {month.year}, Attività IVA e Sezionale delle rette.</li>
              <li>Seleziona tutti i file .xml (Ctrl+A) e trascinali nel riquadro “Trascina qui i file da importare”.</li>
              <li>Controlla che ogni riga sia in stato importato; da lì il portale le invia allo SdI e le conserva.</li>
            </ol>
          </div>
          <div className="export-grid">
            <div className="export">
              <b>PDF unico</b>
              <span className="muted small">Tutte le fatture in un file, una per pagina. Comodo da stampare.</span>
              <button className="btn primary" disabled={!!busy} onClick={() => run('pdf', async () => { const e = await ex(); e.download(e.invoicesPdf(issued, school), `Fatture_${slug}.pdf`); })}>{busy === 'pdf' ? 'Preparo…' : 'Scarica PDF'}</button>
            </div>
            <div className="export">
              <b>PDF separati</b>
              <span className="muted small">Un PDF per famiglia in un file ZIP, da inviare via email o in NestApp.</span>
              <button className="btn outline" disabled={!!busy} onClick={() => run('zip', async () => { const e = await ex(); e.download(await e.invoicesPdfZip(issued, school), `Fatture_${slug}_PDF.zip`); })}>{busy === 'zip' ? 'Preparo…' : 'Scarica ZIP'}</button>
            </div>
            <div className="export">
              <b>CSV per gestionale</b>
              <span className="muted small">Una riga per voce di fattura, separatore ";". Si importa in SAP, TeamSystem, Zucchetti o Excel.</span>
              <button className="btn outline" disabled={!!busy} onClick={() => run('csv', async () => { const e = await ex(); e.download(e.invoicesCsv(issued, school), `Fatture_${slug}.csv`); })}>Scarica CSV</button>
            </div>
          </div>
          {canCancel(monthKey) && (
            <div className="row wrap small" style={{ gap: 8 }}>
              <span className="muted">Hai sbagliato qualcosa? Puoi annullare l'ultimo lotto emesso e generarlo di nuovo.</span>
              <button className="btn ghost" style={{ color: 'var(--bad-fg)', fontSize: 14 }} onClick={() => cancelInvoices(monthKey)}>Annulla le fatture di {month.label}</button>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2>{issued ? 'Fatture emesse' : 'Anteprima fatture'}</h2>
        <div className="table-head" style={{ gridTemplateColumns: cols }}><span>Famiglia</span><span>Retta</span><span>Corsi e prestazioni</span><span>Bollo</span><span>Totale</span><span /></div>
        {rows.map((r) => {
          const corsi = r.lines.filter((l) => l.kind === 'corso' || l.kind === 'extra');
          const retta = r.lines.find((l) => l.kind === 'retta')?.amount ?? 0;
          const p = r.preview;
          const bollo = r.lines.find((l) => l.kind === 'bollo')?.amount ?? 0;
          return (
            <div key={r.key} className="table-row" style={{ gridTemplateColumns: cols }}>
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                <b>Famiglia {lastName(r.name)}</b>
                <span className="muted small">{r.name} · {SECTIONS[r.sec]?.name ?? r.sec}{r.inv ? ` · n. ${r.inv.number}` : ''}{p.extraId !== undefined ? ` · fattura a parte: ${invoiceTitle(p)}` : p.months ? ` · ${p.months.length} mesi (${p.monthLabel})` : ''}</span>
              </span>
              <span>{eur2(retta)}</span>
              <span className="small">{corsi.length ? corsi.map((c) => `${c.label ?? c.desc.split(' – ')[0]} ${eur2(c.amount)}`).join(', ') : <span className="muted">Nessun corso</span>}</span>
              <span>{bollo ? eur2(bollo) : '—'}</span>
              <b>{eur2(r.total)}</b>
              <span style={{ justifySelf: 'end' }}>
                {r.inv && (
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn outline" style={{ padding: '0 14px', fontSize: 14 }} onClick={async () => { const e = await ex(); e.download(e.invoicesPdf([r.inv!], school), `${e.fileBase(r.inv!)}.pdf`); }}>PDF</button>
                    <button className="btn outline" style={{ padding: '0 14px', fontSize: 14 }} title="File XML FatturaPA per il gestionale" onClick={async () => { const e = await ex(); e.download(new Blob([e.fatturaPaXml(r.inv!, school)], { type: 'application/xml' }), e.xmlFileName(r.inv!, school)); }}>XML</button>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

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
        {showSchool && <SchoolForm value={school} onChange={setSchool} locked={!!issued} />}
        <div className="muted small">
          Rette e corsi sono fatturati esenti IVA (art. 10 DPR 633/72), come nelle fatture già emesse dal gestionale. Sopra {eur2(BOLLO_THRESHOLD)} si applica il bollo virtuale da 2 €.
          I dati delle famiglie (nomi e codici fiscali) sono ancora di esempio: con quelli finti lo SdI scarterebbe le fatture. 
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
        Puoi usare {'{nome}'} (nome del corso), {'{mese}'}, {'{anno}'} e {'{sezione}'}. Esempio con novembre:
        “{fillText(value.courseText || DEFAULT_COURSE_TEXT, ['2026-11'], { nome: "Corso Pingu's" })}”, “{fillText(value.rettaText || DEFAULT_RETTA_TEXT, ['2026-11'], { sezione: 'Farm' })}”.
        Per scrivere “Corso Pingu's, saldo mese di novembre” usa: {'{nome}'}, saldo mese di {'{mese}'}.
      </div>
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
      setMsg({ ok: true, text: `${r.existing ? 'Famiglia già presente' : 'Aggiunta la famiglia'} ${data.payer.name} (CF ${data.payer.cf}) con ${r.courses.map((c) => `${c.name} ${eur2(c.price)}/mese`).join(', ')}. Ora scegli un mese non ancora fatturato e genera le fatture: la sua avrà solo la prestazione, senza retta.` });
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
