import { useEffect, useMemo, useState } from 'react';
import { SECTIONS, classOfKid, noticeVisibleTo, useClasses, type Kid, type Notice } from '@nestin/shared';
import { Modal } from '../Modal';

const fmt = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const when = (iso: string) => fmt.format(new Date(iso)).replace('.', '').replace(',', ' alle');

/** Una famiglia = i suoi bambini (fratelli insieme). Senza famiglia su Supabase (demo) conta il bambino da solo. */
const famKey = (k: Kid) => k.familyId ?? -k.id;

interface Row { key: number; kids: Kid[]; at?: string }

/**
 * Chi ha risposto a una comunicazione (es. "Confermo di aver letto") e chi non ancora:
 * famiglie destinatarie = quelle con almeno un bambino della sezione a cui è andata la comunicazione.
 */
export function NoticeReplies({ notice, kids, onClose }: { notice: Notice | null; kids: Kid[]; onClose: () => void }) {
  const cls = useClasses();
  const [tab, setTab] = useState<'si' | 'no'>('si');
  // Si apre su "Hanno risposto"; se nessuno ha ancora risposto, direttamente su "Non ancora"
  const hasReplies = (notice?.replyList?.length ?? 0) > 0;
  useEffect(() => { setTab(hasReplies ? 'si' : 'no'); }, [notice?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useMemo(() => {
    if (!notice) return null;
    const answered = new Map((notice.replyList ?? []).map((r) => [r.familyId, r.at]));
    const fams = new Map<number, Row>();
    // Tutti i bambini delle famiglie che hanno risposto, più quelli a cui la comunicazione è arrivata
    for (const k of kids) {
      const key = famKey(k);
      if (!answered.has(key) && !noticeVisibleTo(notice.target, k.sec)) continue;
      const row = fams.get(key) ?? { key, kids: [], at: answered.get(key) };
      row.kids.push(k);
      fams.set(key, row);
    }
    const rows = [...fams.values()];
    const yes = rows.filter((r) => r.at).sort((a, b) => a.at!.localeCompare(b.at!));
    const no = rows.filter((r) => !r.at).sort((a, b) => a.kids[0].name.localeCompare(b.kids[0].name, 'it'));
    // Risposte di famiglie che qui non si vedono (es. bambini di altre classi per un'insegnante, o ritirati)
    const hidden = (notice.replyList ?? []).filter((r) => !fams.has(r.familyId)).length;
    return { yes, no, hidden };
  }, [notice, kids]);

  const place = (k: Kid) => {
    const secName = SECTIONS[k.sec]?.name ?? k.sec;
    if (cls.structure === 'solo_sezioni') return secName;
    const c = classOfKid(cls, k.id);
    if (!c) return secName;
    return c.name.toLowerCase().startsWith(secName.toLowerCase()) ? c.name : `${secName} · ${c.name}`;
  };

  const total = data ? data.yes.length + data.hidden + data.no.length : 0;
  const answered = data ? data.yes.length + data.hidden : 0;
  const list = data ? (tab === 'si' ? data.yes : data.no) : [];

  return (
    <Modal open={!!notice} onClose={onClose} title={notice ? `Risposte · ${notice.title}` : ''}>
      {notice && data && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="muted small">Pulsante in NestApp: “{notice.action}”</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="badge ok">{answered} {answered === 1 ? 'ha risposto' : 'hanno risposto'}</span>
            <span className="badge sun">{data.no.length} non ancora</span>
            <span className="muted small">su {total} {total === 1 ? 'famiglia' : 'famiglie'}</span>
          </div>
          {total > 0 && (
            <div aria-hidden="true" style={{ height: 8, borderRadius: 8, background: 'var(--line, #e6e9f0)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round((answered / total) * 100)}%`, height: '100%', background: 'var(--ok-fg, #2f8a4c)' }} />
            </div>
          )}
          <div className="row wrap" role="tablist" style={{ gap: 8 }}>
            <button role="tab" aria-selected={tab === 'si'} className={`chip${tab === 'si' ? ' on' : ''}`} onClick={() => setTab('si')}>Hanno risposto ({data.yes.length})</button>
            <button role="tab" aria-selected={tab === 'no'} className={`chip${tab === 'no' ? ' on' : ''}`} onClick={() => setTab('no')}>Non ancora ({data.no.length})</button>
          </div>
          {list.length === 0 && (
            <div className="muted">{tab === 'si' ? 'Nessuna famiglia ha ancora risposto.' : 'Hanno risposto tutte le famiglie.'}</div>
          )}
          <div className="stack" style={{ gap: 0 }}>
            {list.map((r) => (
              <div key={r.key} className="row" style={{ gap: 10, padding: '10px 0', borderBottom: '1px solid var(--line, #e6e9f0)', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{r.kids.map((k) => k.name).join(', ')}</div>
                  <div className="muted small">{[...new Set(r.kids.map(place))].join(' · ')}</div>
                </div>
                {r.at
                  ? <div className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><span className="badge ok">{notice.doneLabel ?? 'Risposto'}</span><div className="muted" style={{ marginTop: 4 }}>{when(r.at)}</div></div>
                  : <span className="badge sun" style={{ whiteSpace: 'nowrap' }}>In attesa</span>}
              </div>
            ))}
          </div>
          {tab === 'si' && data.hidden > 0 && (
            <div className="muted small">{data.hidden === 1 ? 'Un’altra famiglia ha' : `Altre ${data.hidden} famiglie hanno`} risposto, ma i bambini non sono tra quelli che puoi vedere.</div>
          )}
        </div>
      )}
    </Modal>
  );
}
