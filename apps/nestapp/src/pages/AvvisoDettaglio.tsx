import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store';

export function AvvisoDettaglio() {
  const { id } = useParams();
  const { notices, done, markDone, refresh } = useStore();
  const nav = useNavigate();
  const n = notices.find((x) => x.id === Number(id));
  /** Aperto da una notifica: la comunicazione può essere più nuova dei dati in memoria, quindi prima rileggiamo. */
  const [checked, setChecked] = useState<string | null>(null);
  useEffect(() => {
    if (n || checked === id) return;
    let alive = true;
    void refresh().finally(() => { if (alive) setChecked(id ?? null); });
    return () => { alive = false; };
  }, [n, id, checked, refresh]);
  if (!n) return checked === id ? <Navigate to="/avvisi" replace /> : <div className="muted" style={{ padding: 18 }}>Carico la comunicazione…</div>;
  const isDone = !!done[n.id];

  return (
    <>
      <button className="back" onClick={() => nav('/avvisi')}>← Avvisi</button>
      <div className="pcard" style={{ padding: 18, gap: 12 }}>
        <h2 style={{ fontSize: 23, lineHeight: 1.15 }}>{n.title}</h2>
        <div style={{ color: '#3b4a66' }}>{n.body}</div>
        {n.action && (
          <button className={`pbtn ${isDone ? 'ok' : 'primary'}`} disabled={isDone} onClick={() => markDone(n.id)}>
            {isDone ? n.doneLabel : n.action}
          </button>
        )}
      </div>
    </>
  );
}
