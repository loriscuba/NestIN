import { useMemo, useState } from 'react';
import {
  BILLING_MONTHS, SCHOOL_MONTHS, SECTIONS, SECTION_IDS, addMonths, cap, eur2, itDate, monthOf, monthsBetween, round2,
  type BillingExtra, type MonthRange
} from '@nestin/shared';
import { useStore } from '../store';
import type { ExtraDraft } from '../extrasSync';

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const num = (s: string): number => round2(Number(s.replace(',', '.')) || 0);
/** "Esame Cambridge Starter del 16 gennaio 2027" → anno successivo nei testi. */
const nextYearText = (t: string): string => t.replace(/\b(20\d{2})\b/g, (y) => String(Number(y) + 1));
const nextYearDate = (d?: string): string | undefined => (d ? `${Number(d.slice(0, 4)) + 1}${d.slice(4)}` : undefined);

const EMPTY: ExtraDraft = { kind: 'gruppo', name: '', descr: '', amount: 0, monthKey: '2027-01', separate: false, kidIds: [] };

/** Nel mese ci sono già avvisi di pagamento o fatture. */
function useIssued() {
  const { invoices, payNotices } = useStore();
  return (monthKey: string) => !!invoices[monthKey]?.length || Object.values(payNotices).some((n) => n.monthKey === monthKey);
}

/**
 * Prestazioni una tantum per gruppi di bambini (esami Cambridge, gite, materiale…): si fatturano una sola volta
 * nel mese di competenza, nella fattura del mese o in una fattura a parte, con le stesse regole di esenzione e bollo.
 */
export function PrestazioniUnaTantum() {
  const { extras, removeExtra, kids } = useStore();
  const issued = useIssued();
  const [draft, setDraft] = useState<ExtraDraft | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const nameOf = (id: number) => kids.find((k) => k.id === id)?.name ?? `Bambino ${id}`;

  const byMonth = useMemo(() => {
    const m = new Map<string, BillingExtra[]>();
    for (const x of [...extras].sort((a, b) => a.monthKey.localeCompare(b.monthKey) || a.name.localeCompare(b.name))) {
      m.set(x.monthKey, [...(m.get(x.monthKey) ?? []), x]);
    }
    return [...m.entries()];
  }, [extras]);

  const open = (d: ExtraDraft) => {
    setDraft(d);
    setTimeout(() => document.getElementById('prestazione-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const duplicate = (x: BillingExtra) => open({
    kind: x.kind, name: nextYearText(x.name), descr: nextYearText(x.descr), amount: x.amount, monthKey: addMonths(x.monthKey, 12),
    date: nextYearDate(x.date), separate: x.separate, kidIds: x.kidIds.filter((id) => kids.some((k) => k.id === id)), copiedFrom: x.id
  });

  return (
    <div className="card" id="prestazioni">
      <div className="row between wrap">
        <div>
          <h2>Prestazioni una tantum</h2>
          <div className="muted small">
            Esami, gite, iscrizioni, centro estivo: si pagano una volta sola. Scegli il mese di competenza e i bambini:
            la prestazione entra nel loro avviso di pagamento di quel mese e poi nella fattura, con esenzione e bollo come le rette.
          </div>
        </div>
        {!draft && <button className="btn primary" onClick={() => open({ ...EMPTY })}>Nuova prestazione</button>}
      </div>

      {draft && <ExtraForm key={draft.id ?? `new-${draft.copiedFrom ?? ''}`} initial={draft} onClose={() => setDraft(null)} />}

      {byMonth.length === 0 && !draft && <div className="muted">Nessuna prestazione una tantum. Esempio: “Esame Cambridge Starter” a gennaio per i bambini che lo sostengono.</div>}
      {byMonth.map(([monthKey, list]) => (
        <div key={monthKey} className="stack" style={{ gap: 8 }}>
          <div className="label">{cap(monthOf(monthKey).label)}{issued(monthKey) ? ' · avvisi del mese già inviati' : ''}</div>
          {list.map((x) => (
            <div key={x.id} className="extra-row">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <b>{x.name}{x.date ? ` · ${itDate(x.date)}` : ''}</b>
                <span className="muted small">
                  {x.kind === 'singola' ? `Voce manuale · ${x.kidIds.map(nameOf).join(', ') || 'nessun bambino'}` : `${x.kidIds.length} ${x.kidIds.length === 1 ? 'bambino' : 'bambini'}`}
                  {' · '}{eur2(x.amount)} ciascuno{x.kind === 'gruppo' && x.kidIds.length > 1 ? ` · ${eur2(x.amount * x.kidIds.length)} in tutto` : ''}

                </span>
                {x.descr && x.descr !== x.name && <span className="small">In fattura: “{x.descr}”</span>}
              </div>
              <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                <button className="btn outline sm" onClick={() => open({ ...x })}>Modifica</button>
                <button className="btn outline sm" onClick={() => duplicate(x)} title="Stessa prestazione un anno dopo: controlli i bambini e salvi">Duplica per l'anno dopo</button>
                {confirmDel === x.id ? (
                  <>
                    <button className="btn ghost sm" style={{ color: 'var(--bad-fg)' }} onClick={() => { void removeExtra(x.id); setConfirmDel(null); }}>Sì, elimina</button>
                    <button className="btn ghost sm" onClick={() => setConfirmDel(null)}>No</button>
                  </>
                ) : (
                  <button className="btn ghost sm" style={{ color: 'var(--bad-fg)' }} onClick={() => setConfirmDel(x.id)}>Elimina</button>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Modulo di una prestazione: dati in fattura e scelta dei bambini (per sezione, per corso o uno per uno). */
function ExtraForm({ initial, onClose }: { initial: ExtraDraft; onClose: () => void }) {
  const { kids, courses, enrollments, extras, saveExtra, billState } = useStore();
  const issued = useIssued();
  const nameOf = (id: number) => kids.find((k) => k.id === id)?.name ?? `Bambino ${id}`;
  const [d, setD] = useState<ExtraDraft>(initial);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount).replace('.', ',') : '');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<ExtraDraft>) => setD((x) => ({ ...x, ...p }));
  const match = (name: string) => name.toLowerCase().includes(q.trim().toLowerCase());
  const pickMany = (ids: number[]) => {
    const all = ids.length > 0 && ids.every((id) => d.kidIds.includes(id));
    set({ kidIds: all ? d.kidIds.filter((k) => !ids.includes(k)) : [...d.kidIds, ...ids.filter((id) => !d.kidIds.includes(id))] });
  };
  const others = extras.filter((x) => x.id !== d.id && x.kidIds.length > 0);
  const months = BILLING_MONTHS.some((m) => m.key === d.monthKey) ? BILLING_MONTHS : [...BILLING_MONTHS, monthOf(d.monthKey)];
  const value = num(amount);
  const late = d.kidIds.filter((id) => billState(d.monthKey, id) !== 'todo');
  const autoDescr = d.name.trim() ? `${d.name.trim()}${d.date ? ` del ${itDate(d.date)}` : ''}` : '';

  const save = async () => {
    if (!d.name.trim()) { setErr('Scrivi il nome della prestazione.'); return; }
    if (!value) { setErr("Scrivi l'importo per bambino."); return; }
    if (!d.kidIds.length) { setErr('Scegli almeno un bambino.'); return; }
    setBusy(true);
    const id = await saveExtra({ ...d, amount: value, descr: d.descr.trim() || autoDescr, kind: d.kidIds.length === 1 && d.kind === 'singola' ? 'singola' : d.kind });
    setBusy(false);
    if (id === null) { setErr('Non sono riuscito a salvare: riprova.'); return; }
    onClose();
  };

  return (
    <div className="extra-form" id="prestazione-form">
      <div className="row between wrap">
        <b style={{ fontSize: 18 }}>{d.id ? 'Modifica prestazione' : d.copiedFrom ? "Prestazione dell'anno dopo" : 'Nuova prestazione'}</b>
        {d.copiedFrom && !d.id && <span className="muted small">Copiata con gli stessi bambini: togli chi non la fa più e aggiungi i nuovi.</span>}
      </div>
      <div className="course-form">
        <label><span className="label">Nome</span>
          <input className="input" value={d.name} placeholder="Esame Cambridge Starter" onChange={(e) => set({ name: e.target.value })} /></label>
        <label><span className="label">Importo per bambino (€)</span>
          <input className="input" inputMode="decimal" value={amount} placeholder="95,00" onChange={(e) => setAmount(e.target.value)} /></label>
        <label><span className="label">Data (facoltativa)</span>
          <input className="input" type="date" value={d.date ?? ''} onChange={(e) => set({ date: e.target.value || undefined, ...(e.target.value ? { monthKey: e.target.value.slice(0, 7) } : {}) })} /></label>
        <label><span className="label">Mese in cui fatturarla</span>
          <select className="input" value={d.monthKey} onChange={(e) => set({ monthKey: e.target.value })}>
            {months.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}{issued(m.key) ? ' · avvisi già inviati' : ''}</option>)}
          </select></label>
        <label style={{ gridColumn: '1 / -1' }}><span className="label">Descrizione in fattura</span>
          <input className="input" value={d.descr} placeholder={autoDescr || 'Esame Cambridge Starter del 16/01/2027'} onChange={(e) => set({ descr: e.target.value })} /></label>
      </div>
      {late.length > 0 && (
        <div className="xml-warn small">
          {late.length === 1 ? `${nameOf(late[0])} ha già` : `${late.length} bambini scelti hanno già`} l'avviso o la fattura di {monthOf(d.monthKey).label}: la prestazione entra solo negli avvisi ancora da inviare.
          Se non hanno pagato, togli l'avviso in Fatturazione e rimandalo; altrimenti scegli un mese successivo.
        </div>
      )}

      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="label">Bambini {d.kidIds.length > 0 && <span className="muted">· {d.kidIds.length} scelti · {eur2(value * d.kidIds.length)} in tutto</span>}</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <input className="input" style={{ width: 180 }} placeholder="Cerca per nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca bambino" />
          {courses.length > 0 && (
            <select className="input" style={{ width: 'auto' }} value="" onChange={(e) => { const c = Number(e.target.value); pickMany(kids.filter((k) => (enrollments[k.id] ?? []).includes(c)).map((k) => k.id)); }} aria-label="Scegli gli iscritti a un corso">
              <option value="">Iscritti a un corso…</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {others.length > 0 && (
            <select className="input" style={{ width: 'auto' }} value="" onChange={(e) => { const x = others.find((o) => o.id === Number(e.target.value)); if (x) pickMany(x.kidIds.filter((id) => kids.some((k) => k.id === id))); }} aria-label="Copia i bambini di un'altra prestazione">
              <option value="">Bambini di un'altra prestazione…</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.name} · {monthOf(o.monthKey).label}</option>)}
            </select>
          )}
          {d.kidIds.length > 0 && <button className="btn ghost" onClick={() => set({ kidIds: [] })}>Deseleziona</button>}
        </div>
      </div>
      {SECTION_IDS.map((sec) => {
        const group = kids.filter((k) => k.sec === sec && match(k.name));
        if (!group.length) return null;
        const ids = group.map((k) => k.id);
        const all = ids.every((id) => d.kidIds.includes(id));
        return (
          <div key={sec} className="assign-sec">
            <div className="row" style={{ gap: 10 }}>
              <span className={`badge ${sec}`}>{SECTIONS[sec]?.name ?? sec}</span>
              <button className="btn ghost small" onClick={() => pickMany(ids)}>{all ? 'Togli la sezione' : 'Tutta la sezione'}</button>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              {group.map((k) => {
                const on = d.kidIds.includes(k.id);
                return (
                  <button key={k.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => set({ kidIds: toggle(d.kidIds, k.id) })}>
                    {k.name}{k.eta && k.eta !== '—' ? <span className="muted"> · {k.eta}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {err && <div className="small" style={{ color: 'var(--bad-fg)' }}>{err}</div>}
      <div className="row wrap" style={{ gap: 10, borderTop: '1px solid var(--line-soft)', paddingTop: 14 }}>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Salvo…' : 'Salva prestazione'}</button>
        <button className="btn outline" onClick={onClose}>Annulla</button>
      </div>
    </div>
  );
}

/** Voci manuali di un bambino (centro estivo, iscrizione, acconto…), nella sua scheda. */
export function VociManuali({ kidId }: { kidId: number }) {
  const { extras, saveExtra, removeExtra, billState } = useStore();
  const mine = extras.filter((x) => x.kidIds.includes(kidId)).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [monthKey, setMonthKey] = useState('2027-06');
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    const v = num(amount);
    if (!name.trim() || !v) { setErr('Scrivi descrizione e importo.'); return; }
    const id = await saveExtra({ kind: 'singola', name: name.trim(), descr: name.trim(), amount: v, monthKey, separate: false, kidIds: [kidId] });
    if (id === null) { setErr('Non sono riuscito a salvare: riprova.'); return; }
    setName(''); setAmount(''); setErr(null);
  };
  const remove = (x: BillingExtra) => (x.kind === 'singola' || x.kidIds.length <= 1
    ? removeExtra(x.id)
    : saveExtra({ ...x, kidIds: x.kidIds.filter((k) => k !== kidId) }));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="label">Voci una tantum in fattura</div>
      {mine.length === 0 && <div className="muted small">Nessuna. Aggiungi qui centro estivo, iscrizione o acconto: entrano nell'avviso e nella fattura del mese scelto.</div>}
      {mine.map((x) => (
        <div key={x.id} className="row between wrap small" style={{ gap: 8 }}>
          <span><b>{x.descr || x.name}</b> · {eur2(x.amount)} · {monthOf(x.monthKey).label}{x.kind === 'gruppo' ? ' · prestazione di gruppo' : ''}{billState(x.monthKey, kidId) !== 'todo' ? ' · avviso del mese già inviato' : ''}</span>
          <button className="btn ghost sm" style={{ color: 'var(--bad-fg)' }} onClick={() => void remove(x)}>{x.kind === 'gruppo' && x.kidIds.length > 1 ? 'Togli' : 'Elimina'}</button>
        </div>
      ))}
      <div className="row wrap" style={{ gap: 8 }}>
        <input className="input" style={{ flex: '2 1 200px' }} placeholder="Es. Centro estivo luglio, Iscrizione, Acconto" value={name} onChange={(e) => setName(e.target.value)} aria-label="Descrizione in fattura" />
        <input className="input" style={{ flex: '1 1 90px' }} inputMode="decimal" placeholder="Importo €" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Importo" />
        <select className="input" style={{ flex: '1 1 150px' }} value={monthKey} onChange={(e) => setMonthKey(e.target.value)} aria-label="Mese della fattura">
          {BILLING_MONTHS.map((m) => <option key={m.key} value={m.key}>{cap(m.label)}{billState(m.key, kidId) !== 'todo' ? ' · avviso già inviato' : ''}</option>)}
        </select>
        <button className="btn outline" onClick={() => void add()}>Aggiungi</button>
      </div>
      {err && <div className="small" style={{ color: 'var(--bad-fg)' }}>{err}</div>}
    </div>
  );
}

const rangeLabel = (r: MonthRange) => (r.from === r.to ? cap(monthOf(r.from).label) : `${cap(monthOf(r.from).label)} – ${monthOf(r.to).label}`);

/** Famiglie che pagano più mesi con una sola fattura (es. due tranche: settembre–gennaio e febbraio–giugno). */
export function PagamentiInTranche() {
  const { kids, plans, setPlan, invoices, billState } = useStore();
  const [kidId, setKidId] = useState<number | ''>('');
  const [from, setFrom] = useState('2026-09');
  const [to, setTo] = useState('2027-01');
  const [err, setErr] = useState<string | null>(null);
  const withPlan = kids.filter((k) => plans[k.id]?.length);
  /** Nella tranche c'è un mese con avviso o fattura già fatti per il bambino */
  const issuedIn = (r: MonthRange, id: number | '' = kidId) => id !== '' && monthsBetween(r.from, r.to).some((m) => billState(m, id) !== 'todo');
  /** Due tranche dell'anno scolastico (fino a gennaio e febbraio–giugno), dai mesi non ancora fatturati. */
  const start = SCHOOL_MONTHS.find((m) => !invoices[m.key]?.length && (kidId === '' || billState(m.key, kidId) === 'todo'))?.key ?? '2027-02';
  const two: MonthRange[] = [
    ...(start <= '2027-01' ? [{ from: start, to: '2027-01' }] : []),
    ...(start <= '2027-06' ? [{ from: start > '2027-02' ? start : '2027-02', to: '2027-06' }] : [])
  ];
  const add = (ranges: MonthRange[]) => {
    if (kidId === '') { setErr('Scegli un bambino.'); return; }
    const cur = plans[kidId] ?? [];
    for (const r of ranges) {
      if (r.from > r.to) { setErr('Il primo mese deve venire prima dell\'ultimo.'); return; }
      if (cur.some((c) => !(r.to < c.from || r.from > c.to))) { setErr('Questi mesi sono già in un\'altra tranche del bambino.'); return; }
      if (issuedIn(r)) { setErr(`In ${rangeLabel(r)} c'è un mese con avviso o fattura già fatti per questo bambino: scegli mesi ancora da avvisare.`); return; }
    }
    setErr(null);
    void setPlan(kidId, [...cur, ...ranges].sort((a, b) => a.from.localeCompare(b.from)));
  };
  return (
    <div className="card" id="tranche">
      <div>
        <h2>Pagamenti in più mesi</h2>
        <div className="muted small">
          Per chi paga in tranche: un solo avviso nel primo mese, con retta e corsi di tutti i mesi della tranche, e poi una sola fattura.
          Negli altri mesi della tranche non c'è niente da pagare (salvo prestazioni una tantum).
        </div>
      </div>
      {withPlan.map((k) => (
        <div key={k.id} className="row between wrap small" style={{ gap: 8 }}>
          <span><b>{k.name}</b> · {plans[k.id].map(rangeLabel).join(' · ')}</span>
          <span className="row" style={{ gap: 6 }}>
            {plans[k.id].map((r) => (
              <button key={r.from} className="btn ghost sm" disabled={issuedIn(r, k.id)} title={issuedIn(r, k.id) ? 'Avviso o fattura già fatti' : undefined} onClick={() => void setPlan(k.id, plans[k.id].filter((x) => x.from !== r.from))}>
                Togli {monthOf(r.from).label.split(' ')[0]}{r.to !== r.from ? `–${monthOf(r.to).label.split(' ')[0]}` : ''}
              </button>
            ))}
          </span>
        </div>
      ))}
      <div className="row wrap" style={{ gap: 8 }}>
        <select className="input" style={{ flex: '2 1 200px' }} value={kidId} onChange={(e) => setKidId(e.target.value ? Number(e.target.value) : '')} aria-label="Bambino">
          <option value="">Scegli il bambino…</option>
          {kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
        <select className="input" style={{ flex: '1 1 150px' }} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} aria-label="Dal mese">
          {BILLING_MONTHS.map((m) => <option key={m.key} value={m.key}>da {m.label}</option>)}
        </select>
        <select className="input" style={{ flex: '1 1 150px' }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Al mese">
          {BILLING_MONTHS.filter((m) => m.key >= from).map((m) => <option key={m.key} value={m.key}>a {m.label}</option>)}
        </select>
        <button className="btn outline" onClick={() => add([{ from, to }])}>Aggiungi tranche</button>
        {two.length > 0 && <button className="btn ghost" onClick={() => add(two)}>Due tranche: {two.map(rangeLabel).join(' e ')}</button>}
      </div>
      {err && <div className="small" style={{ color: 'var(--bad-fg)' }}>{err}</div>}
    </div>
  );
}
