import { useState } from 'react';
import { SECTION_IDS, targetClass, targetLabel, type NoticeTarget } from '@nestin/shared';
import { useStore } from '../store';
import { usePerms } from '../permissions';
import { NoticeReplies } from './NoticeReplies';

/** Risposte pronte che si possono chiedere alle famiglie (testo del pulsante → testo dopo la risposta). */
const ASKS = [
  { id: 'none', label: 'Nessuna', action: '', done: '' },
  { id: 'letto', label: 'Conferma di lettura', action: 'Confermo di aver letto', done: 'Lettura confermata' },
  { id: 'autorizzo', label: 'Autorizzazione', action: 'Autorizzo la partecipazione', done: 'Autorizzazione inviata' },
  { id: 'presenza', label: 'Adesione', action: 'Ci saremo', done: 'Adesione inviata' }
] as const;
type AskId = (typeof ASKS)[number]['id'];

export function Comunicazioni() {
  const { notices, sendNotice, deleteNotice, role, kids } = useStore();
  const { live, visible, setVisible } = usePerms();
  const [composing, setComposing] = useState(false);
  const [target, setTarget] = useState<NoticeTarget>('Tutti');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [ask, setAsk] = useState<AskId>('none');
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [visErr, setVisErr] = useState<string | null>(null);
  const [repliesOf, setRepliesOf] = useState<number | null>(null);
  /** In NestApp la sezione Avvisi può essere nascosta dall'Amministratore: allora le famiglie non le vedono. */
  const familiesSee = visible.nestapp.avvisi !== false;

  const reset = () => { setComposing(false); setTitle(''); setBody(''); setTarget('Tutti'); setAsk('none'); };
  const send = () => {
    if (!title.trim() || !body.trim()) return;
    const a = ASKS.find((x) => x.id === ask)!;
    sendNotice(title.trim(), body.trim(), target, a.action ? { action: a.action, done: a.done } : undefined);
    reset();
  };

  return (
    <section className="stack">
      {live && !familiesSee && (
        <div className="card sun" style={{ gap: 8 }}>
          <strong>Le famiglie non vedono ancora le comunicazioni</strong>
          <div className="muted">In NestApp la sezione Avvisi è nascosta. Le comunicazioni restano salvate e compaiono ai genitori appena la rendi visibile (anche dalla pagina Moduli).</div>
          {role === 'segreteria' && (
            <button className="btn outline" style={{ alignSelf: 'flex-start' }}
              onClick={async () => setVisErr(await setVisible('nestapp', 'avvisi', true))}>Mostra Avvisi in NestApp</button>
          )}
          {visErr && <div className="badge bad" style={{ whiteSpace: 'normal' }}>{visErr}</div>}
        </div>
      )}
      {!composing && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setComposing(true)}>Nuova comunicazione</button>}
      {composing && (
        <div className="card" style={{ border: '2px solid var(--sun)' }}>
          <h2>Nuova comunicazione</h2>
          <div className="label">A chi</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {(['Tutti', ...SECTION_IDS] as NoticeTarget[]).map((t) => <button key={t} className={`chip${target === t ? ' on' : ''}`} onClick={() => setTarget(t)}>{targetLabel(t)}</button>)}
          </div>
          <label className="label" htmlFor="titolo">Titolo</label>
          <input id="titolo" className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. Festa di Natale" />
          <label className="label" htmlFor="testo">Messaggio</label>
          <textarea id="testo" className="input" rows={5} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Scrivi il testo per le famiglie" />
          <div className="label">Risposta delle famiglie</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {ASKS.map((a) => <button key={a.id} className={`chip${ask === a.id ? ' on' : ''}`} onClick={() => setAsk(a.id)}>{a.label}</button>)}
          </div>
          {ask !== 'none' && <div className="muted small">In NestApp i genitori vedranno il pulsante “{ASKS.find((a) => a.id === ask)!.action}” e qui conterai le risposte.</div>}
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary" onClick={send} disabled={!title.trim() || !body.trim()}>Invia alle famiglie</button>
            <button className="btn outline" onClick={reset}>Annulla</button>
          </div>
        </div>
      )}
      {notices.length === 0 && (
        <div className="card" style={{ gap: 4 }}>
          <strong>Nessuna comunicazione inviata</strong>
          <div className="muted">Le comunicazioni che scrivi qui arrivano ai genitori nella sezione Avvisi di NestApp.</div>
        </div>
      )}
      {notices.map((m) => (
        <div key={m.id} className="card notice" style={{ gap: 6 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <span className="big" style={{ fontSize: 20 }}>{m.title}</span>
            <span className={`badge ${targetClass(m.target)}`}>{targetLabel(m.target)}</span>
            {m.fresh && <span className="badge navy">Appena inviata</span>}
            <span className="muted small" style={{ marginLeft: 'auto' }}>{m.date}{m.author ? ` · ${m.author}` : ''}</span>
          </div>
          <div style={{ color: '#3b4a66', whiteSpace: 'pre-line' }}>{m.body}</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {m.action && (
              <button type="button" className="badge info badge-btn" title="Vedi chi ha risposto" onClick={() => setRepliesOf(m.id)}>
                {m.replies ?? 0} {m.replies === 1 ? 'risposta' : 'risposte'} · “{m.action}” · Vedi chi
              </button>
            )}
            <span style={{ marginLeft: 'auto' }} />
            {confirmDel === m.id ? (
              <>
                <span className="small">Eliminarla anche per le famiglie?</span>
                <button className="btn outline" style={{ minHeight: 36 }} onClick={() => setConfirmDel(null)}>No</button>
                <button className="btn" style={{ minHeight: 36, background: 'var(--bad-fg)', color: '#fff' }} onClick={() => { deleteNotice(m.id); setConfirmDel(null); }}>Elimina</button>
              </>
            ) : (
              <button className="btn outline" style={{ minHeight: 36 }} onClick={() => setConfirmDel(m.id)}>Elimina</button>
            )}
          </div>
        </div>
      ))}
      <NoticeReplies notice={notices.find((n) => n.id === repliesOf) ?? null} kids={kids} onClose={() => setRepliesOf(null)} />
    </section>
  );
}
