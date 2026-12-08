import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadMeTeacher, meetingsToday, slotOfTeacher, useClasses, useCloud, useMeetings } from '@nestin/shared';
import { useStore } from './store';
import { ICONS, NavIcon } from './Sidebar';

/** Savona (sede della scuola). */
const LAT = 44.31;
const LON = 8.48;
const CACHE_KEY = 'nestin.meteo';
const CACHE_MS = 20 * 60 * 1000;

type Meteo = { temp: number; code: number; day: boolean; at: number };

/** Codici meteo WMO di Open-Meteo → descrizione breve e icona. */
function meteoLabel(code: number, day: boolean): { text: string; icon: string } {
  if (code === 0) return { text: 'sereno', icon: day ? '☀️' : '🌙' };
  if (code === 1) return { text: 'poco nuvoloso', icon: day ? '🌤️' : '🌙' };
  if (code === 2) return { text: 'parz. nuvoloso', icon: '⛅' };
  if (code === 3) return { text: 'nuvoloso', icon: '☁️' };
  if (code === 45 || code === 48) return { text: 'nebbia', icon: '🌫️' };
  if (code >= 51 && code <= 57) return { text: 'pioviggine', icon: '🌦️' };
  if (code >= 61 && code <= 67) return { text: 'pioggia', icon: '🌧️' };
  if (code >= 71 && code <= 77) return { text: 'neve', icon: '🌨️' };
  if (code >= 80 && code <= 82) return { text: 'rovesci', icon: '🌦️' };
  if (code === 85 || code === 86) return { text: 'neve', icon: '🌨️' };
  if (code >= 95) return { text: 'temporale', icon: '⛈️' };
  return { text: '', icon: '🌡️' };
}

function readCache(): Meteo | null {
  try {
    const m = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? 'null') as Meteo | null;
    return m && Date.now() - m.at < CACHE_MS ? m : null;
  } catch { return null; }
}

/** Meteo attuale di Savona da Open-Meteo (gratuito, senza chiave). Se non risponde, non si mostra nulla. */
function useMeteo(): Meteo | null {
  const [meteo, setMeteo] = useState<Meteo | null>(readCache);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (readCache()) return;
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code,is_day&timezone=Europe%2FRome`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j) => {
          const c = j?.current;
          if (!c || typeof c.temperature_2m !== 'number') return;
          const m: Meteo = { temp: Math.round(c.temperature_2m), code: Number(c.weather_code) || 0, day: c.is_day !== 0, at: Date.now() };
          try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(m)); } catch { /* spazio pieno: pazienza */ }
          if (alive) setMeteo(m);
        })
        .catch(() => { /* meteo non disponibile: la fascia mostra solo data e numeri */ });
    };
    load();
    const t = window.setInterval(load, CACHE_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, []);
  return meteo;
}

/**
 * Fascia in alto: data di oggi, meteo di Savona e i numeri del giorno.
 * Ogni numero compare solo se il ruolo lo può vedere (modulo acceso + permesso), come nella Panoramica.
 */
export function TopStrip({ compact, dateLabel }: { compact: boolean; dateLabel: string }) {
  const { kids, absMon, can, role } = useStore();
  const nav = useNavigate();
  const cloud = useCloud();
  const cls = useClasses();
  const { slots } = useMeetings();
  const meteo = useMeteo();

  const iscritti = kids.filter((k) => !k.soloCorsi);
  const presenti = iscritti.filter((k) => k.present).length;
  const assenze = kids.filter((k) => absMon[k.id]).length;
  const showColloqui = can('agenda') || can('colloqui');
  const today = meetingsToday();
  const teacherId = role === 'maestra' ? (cloud.role === 'staff' ? cloud.userId : loadMeTeacher()) : undefined;
  const colloqui = showColloqui
    ? slots.filter((s) => s.date === today && s.booking && s.booking.status !== 'rifiutato' && (!teacherId || slotOfTeacher(s, teacherId, cls))).length
    : 0;

  const chips: { key: string; icon: string; value: string; label: string; title: string; to: string }[] = [];
  if (can('presenze')) chips.push({ key: 'pres', icon: ICONS['/presenze'], value: `${presenti}/${iscritti.length}`, label: 'presenti', title: `${presenti} bambini presenti su ${iscritti.length} iscritti`, to: '/presenze' });
  if (can('pasti')) chips.push({ key: 'abs', icon: ICONS['/pasti'], value: String(assenze), label: assenze === 1 ? 'assenza segnalata' : 'assenze segnalate', title: `${assenze} assenze segnalate dai genitori per i pasti`, to: '/pasti' });
  if (showColloqui) chips.push({ key: 'coll', icon: ICONS['/agenda'], value: String(colloqui), label: colloqui === 1 ? 'colloquio oggi' : 'colloqui oggi', title: `${colloqui} colloqui oggi`, to: can('agenda') ? '/agenda' : '/colloqui' });

  const m = meteo ? meteoLabel(meteo.code, meteo.day) : null;

  return (
    <div className={`topstrip${compact ? ' compact' : ''}`}>
      <div className="topstrip-day" title={m ? `Savona: ${meteo!.temp}° ${m.text}` : undefined}>
        {!compact && <span className="topstrip-date">{dateLabel}</span>}
        {m && (
          <span className="topstrip-meteo">
            <span aria-hidden="true">{m.icon}</span>
            <b>{meteo!.temp}°</b>
            {!compact && m.text && <span className="muted">{m.text}</span>}
          </span>
        )}
      </div>
      {chips.map((c) => (
        <button key={c.key} type="button" className="topstrip-chip" title={c.title} aria-label={c.title} onClick={() => nav(c.to)}>
          <NavIcon d={c.icon} />
          <b>{c.value}</b>
          {!compact && <span>{c.label}</span>}
        </button>
      ))}
    </div>
  );
}
