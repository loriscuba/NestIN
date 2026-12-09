import { useMemo, useState } from 'react';
import { SECTIONS, classShortName, saveFile, downloadErrorText, type SchoolClass } from '@nestin/shared';
import { useStore } from '../store';
import { todayRome } from '../opsSync';
import { addDays, isoWeekday, shortDay, useAttendanceRange, type AttState } from '../attendance';

/**
 * Report presenze per classe, per giorno o per bambino, su un periodo.
 * Conta solo i giorni in cui la classe ha avuto l'appello (almeno una presenza o assenza segnata):
 * in quei giorni i bambini della classe senza segno risultano "non segnati".
 * Esportazione CSV (separatore ";", si apre in Excel); su iPhone passa dal riquadro "File pronto".
 */

type View = 'classe' | 'giorno' | 'bambino';
interface Rec { day: string; classId: number | null; kidId: number; state: AttState }
interface Tot { present: number; absent: number; none: number }

const pct = (t: Tot): string => {
  const all = t.present + t.absent + t.none;
  return all ? `${Math.round((t.present / all) * 100)}%` : '—';
};
const add = (t: Tot, s: AttState) => { t[s]++; };
const zero = (): Tot => ({ present: 0, absent: 0, none: 0 });

const csvCell = (v: string | number): string => {
  const t = String(v);
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const csvBlob = (head: string[], rows: (string | number)[][]): Blob =>
  new Blob(['﻿' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });

const STATE_LABEL: Record<AttState, string> = { present: 'Presente', absent: 'Assente', none: 'Non segnato' };

export function PresenzeReport({ classes, initialClassId }: {
  /** Classi che l'utente può vedere (Insegnante: le sue) */
  classes: SchoolClass[];
  initialClassId?: number;
}) {
  const { kids } = useStore();
  const today = todayRome();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [classId, setClassId] = useState<string>(initialClassId != null ? String(initialClassId) : '');
  const [kidId, setKidId] = useState('');
  const [view, setView] = useState<View>(initialClassId != null ? 'bambino' : 'classe');
  const [dlErr, setDlErr] = useState<string | null>(null);
  const { rows, loading, error } = useAttendanceRange(from, to);

  const kidName = useMemo(() => new Map(kids.map((k) => [k.id, k.name])), [kids]);
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const classOfKid = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of classes) for (const k of c.kidIds) m.set(k, c.id);
    return m;
  }, [classes]);
  const className = (id: number | null) => {
    const c = id != null ? classById.get(id) : undefined;
    if (!c) return 'Senza classe';
    const sec = c.sec ? SECTIONS[c.sec]?.name : undefined;
    const short = classShortName(c, sec);
    return sec && short.toLowerCase() !== sec.toLowerCase() ? `${short} (${sec})` : short;
  };

  const kidOptions = useMemo(() => {
    const pool = classId ? classById.get(Number(classId))?.kidIds ?? [] : classes.flatMap((c) => c.kidIds);
    return [...new Set(pool)].map((id) => ({ id, name: kidName.get(id) ?? `Bambino ${id}` })).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [classId, classes, classById, kidName]);

  /** Un record per bambino per giorno di appello della sua classe. */
  const recs = useMemo<Rec[]>(() => {
    const allowed = new Set(classes.map((c) => c.id));
    const out: Rec[] = [];
    const seen = new Set<string>();
    const days = new Map<number, Set<string>>(); // classe → giorni con appello
    for (const r of rows) {
      const cid = r.classId ?? classOfKid.get(r.kidId) ?? null;
      if (cid == null || !allowed.has(cid)) continue;
      out.push({ day: r.day, classId: cid, kidId: r.kidId, state: r.present ? 'present' : 'absent' });
      seen.add(`${r.day}:${r.kidId}`);
      if (!days.has(cid)) days.set(cid, new Set());
      days.get(cid)!.add(r.day);
    }
    for (const [cid, ds] of days) {
      const c = classById.get(cid);
      if (!c) continue;
      for (const d of ds) for (const k of c.kidIds) {
        if (!seen.has(`${d}:${k}`)) out.push({ day: d, classId: cid, kidId: k, state: 'none' });
      }
    }
    return out.filter((r) => (!classId || r.classId === Number(classId)) && (!kidId || r.kidId === Number(kidId)));
  }, [rows, classes, classById, classOfKid, classId, kidId]);

  const total = useMemo(() => { const t = zero(); for (const r of recs) add(t, r.state); return t; }, [recs]);

  const byClass = useMemo(() => {
    const m = new Map<number, { tot: Tot; days: Set<string> }>();
    for (const r of recs) {
      const k = r.classId ?? -1;
      if (!m.has(k)) m.set(k, { tot: zero(), days: new Set() });
      const e = m.get(k)!; add(e.tot, r.state); e.days.add(r.day);
    }
    return [...m.entries()].map(([id, e]) => ({ id, name: className(id), ...e }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [recs]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => {
    const m = new Map<string, { day: string; classId: number | null; tot: Tot; absent: string[]; none: string[] }>();
    for (const r of recs) {
      const k = `${r.day}|${r.classId}`;
      if (!m.has(k)) m.set(k, { day: r.day, classId: r.classId, tot: zero(), absent: [], none: [] });
      const e = m.get(k)!; add(e.tot, r.state);
      if (r.state === 'absent') e.absent.push(kidName.get(r.kidId) ?? '');
      if (r.state === 'none') e.none.push(kidName.get(r.kidId) ?? '');
    }
    return [...m.values()].map((e) => ({ ...e, name: className(e.classId) }))
      .sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name, 'it'));
  }, [recs, kidName]); // eslint-disable-line react-hooks/exhaustive-deps

  const byKid = useMemo(() => {
    const m = new Map<number, { tot: Tot; classId: number | null }>();
    for (const r of recs) {
      if (!m.has(r.kidId)) m.set(r.kidId, { tot: zero(), classId: r.classId });
      add(m.get(r.kidId)!.tot, r.state);
    }
    return [...m.entries()].map(([id, e]) => ({ id, name: kidName.get(id) ?? `Bambino ${id}`, cls: className(e.classId), tot: e.tot }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [recs, kidName]); // eslint-disable-line react-hooks/exhaustive-deps

  const setPeriod = (f: string, t: string) => { setFrom(f); setTo(t > today ? today : t); };
  const prevMonthEnd = addDays(monthStart, -1);
  const weekStart = addDays(today, -(isoWeekday(today) - 1));
  const schoolStart = `${Number(today.slice(5, 7)) >= 9 ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1}-09-01`;
  const presets = [
    { label: 'Questa settimana', f: weekStart, t: today },
    { label: 'Questo mese', f: monthStart, t: today },
    { label: 'Mese scorso', f: `${prevMonthEnd.slice(0, 7)}-01`, t: prevMonthEnd },
    { label: 'Anno scolastico', f: schoolStart, t: today }
  ];

  const download = async (detail: boolean) => {
    setDlErr(null);
    const name = `presenze_${detail ? 'dettaglio' : view}_${from}_${to}.csv`;
    let blob: Blob;
    if (detail) {
      blob = csvBlob(['Data', 'Classe', 'Bambino', 'Stato'],
        [...recs].sort((a, b) => a.day.localeCompare(b.day) || className(a.classId).localeCompare(className(b.classId)) || (kidName.get(a.kidId) ?? '').localeCompare(kidName.get(b.kidId) ?? ''))
          .map((r) => [r.day, className(r.classId), kidName.get(r.kidId) ?? '', STATE_LABEL[r.state]]));
    } else if (view === 'classe') {
      blob = csvBlob(['Classe', 'Giorni di appello', 'Presenze', 'Assenze', 'Non segnati', '% presenza'],
        byClass.map((c) => [c.name, c.days.size, c.tot.present, c.tot.absent, c.tot.none, pct(c.tot)]));
    } else if (view === 'giorno') {
      blob = csvBlob(['Data', 'Classe', 'Presenti', 'Assenti', 'Non segnati', 'Nomi assenti'],
        byDay.map((d) => [d.day, d.name, d.tot.present, d.tot.absent, d.tot.none, d.absent.join(', ')]));
    } else {
      blob = csvBlob(['Bambino', 'Classe', 'Presenze', 'Assenze', 'Non segnati', '% presenza'],
        byKid.map((k) => [k.name, k.cls, k.tot.present, k.tot.absent, k.tot.none, pct(k.tot)]));
    }
    try { await saveFile(blob, name); } catch (e) { setDlErr(downloadErrorText(e)); }
  };

  return (
    <div className="stack">
      <div className="card" style={{ gap: 14 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          {presets.map((p) => (
            <button key={p.label} className={`chip${from === p.f && to === (p.t > today ? today : p.t) ? ' on' : ''}`} onClick={() => setPeriod(p.f, p.t)}>{p.label}</button>
          ))}
        </div>
        <div className="att-filters">
          <label className="ag-field"><span className="small muted">Dal</span>
            <input className="input" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          </label>
          <label className="ag-field"><span className="small muted">Al</span>
            <input className="input" type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </label>
          <label className="ag-field"><span className="small muted">Classe</span>
            <select className="input" value={classId} onChange={(e) => { setClassId(e.target.value); setKidId(''); }}>
              <option value="">Tutte le classi</option>
              {[...classes].sort((a, b) => className(a.id).localeCompare(className(b.id), 'it'))
                .map((c) => <option key={c.id} value={c.id}>{className(c.id)}</option>)}
            </select>
          </label>
          <label className="ag-field"><span className="small muted">Bambino</span>
            <select className="input" value={kidId} onChange={(e) => setKidId(e.target.value)}>
              <option value="">Tutti i bambini</option>
              {kidOptions.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </label>
        </div>
        <div className="att-sum">
          <span className="badge ok">{total.present} presenze</span>
          <span className="badge warn">{total.absent} assenze</span>
          {total.none > 0 && <span className="badge navy-soft">{total.none} non segnati</span>}
          <span className="badge info">{pct(total)} di presenza</span>
          {loading && <span className="muted small">Carico…</span>}
        </div>
        {error && <div className="card sun small" role="alert">{error}</div>}
      </div>

      <div className="card">
        <div className="row wrap between" style={{ gap: 8 }}>
          <div className="row wrap" role="tablist" aria-label="Suddivisione" style={{ gap: 6 }}>
            {(['classe', 'giorno', 'bambino'] as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={`chip${view === v ? ' on' : ''}`} onClick={() => setView(v)}>
                Per {v}
              </button>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            <button className="btn outline sm" disabled={!recs.length} onClick={() => void download(false)}>Scarica CSV</button>
            <button className="btn ghost sm" disabled={!recs.length} onClick={() => void download(true)}>CSV dettaglio</button>
          </div>
        </div>
        {dlErr && <div className="card sun small" role="alert">{dlErr}</div>}

        {!recs.length && !loading && (
          <div className="muted">Nessuna presenza segnata nel periodo scelto. Le presenze si segnano dall’Agenda settimanale (tocca la classe) o da Presenze → Per classe.</div>
        )}

        {recs.length > 0 && view === 'classe' && (
          <div className="att-table"><table>
            <thead><tr><th>Classe</th><th className="n">Giorni</th><th className="n">Presenze</th><th className="n">Assenze</th><th className="n">Non segnati</th><th className="n">%</th></tr></thead>
            <tbody>{byClass.map((c) => (
              <tr key={c.id}><td><button className="btn ghost sm" style={{ padding: 0, textAlign: 'left' }} onClick={() => { setClassId(String(c.id)); setView('bambino'); }}>{c.name}</button></td>
                <td className="n">{c.days.size}</td><td className="n">{c.tot.present}</td><td className="n">{c.tot.absent}</td><td className="n">{c.tot.none}</td><td className="n">{pct(c.tot)}</td></tr>
            ))}</tbody>
          </table></div>
        )}

        {recs.length > 0 && view === 'giorno' && (
          <div className="att-table"><table>
            <thead><tr><th>Giorno</th><th>Classe</th><th className="n">Presenti</th><th className="n">Assenti</th><th>Assenti / non segnati</th></tr></thead>
            <tbody>{byDay.map((d) => (
              <tr key={`${d.day}|${d.classId}`}>
                <td style={{ whiteSpace: 'nowrap' }}>{shortDay(d.day)}</td><td>{d.name}</td>
                <td className="n">{d.tot.present}/{d.tot.present + d.tot.absent + d.tot.none}</td><td className="n">{d.tot.absent}</td>
                <td className="small">
                  {d.absent.length > 0 && <span>{d.absent.sort().join(', ')}</span>}
                  {d.none.length > 0 && <span className="muted">{d.absent.length ? ' · ' : ''}non segnati: {d.none.sort().join(', ')}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}

        {recs.length > 0 && view === 'bambino' && (
          <div className="att-table"><table>
            <thead><tr><th>Bambino</th><th>Classe</th><th className="n">Presenze</th><th className="n">Assenze</th><th className="n">Non segnati</th><th className="n">%</th></tr></thead>
            <tbody>{byKid.map((k) => (
              <tr key={k.id}><td><b>{k.name}</b></td><td className="small">{k.cls}</td>
                <td className="n">{k.tot.present}</td><td className="n">{k.tot.absent}</td><td className="n">{k.tot.none}</td><td className="n">{pct(k.tot)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
