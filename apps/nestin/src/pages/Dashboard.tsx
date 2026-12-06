import { useNavigate } from 'react-router-dom';
import {
  BOOKING_META, MENU_WEEK, SCHEDULE, SCHOOL_MONTHS, SECTIONS, SECTION_IDS, buildLines, eur, fmtDate, groupName, loadMeTeacher,
  meetingsToday, num, realToday, rettaOf, slotOfTeacher, useClasses, useCloud, useMeetings
} from '@nestin/shared';
import { useStore } from '../store';
import { coursesOn, courseFor, courseTime, todayWeekday, weekdayName } from '../courseSchedule';

const BAR = new Proxy({} as Record<string, string>, { get: (_t, id) => `var(--${String(id)})` });

/**
 * Panoramica: ogni riquadro compare solo se il suo modulo è acceso e il ruolo lo può vedere
 * (can(key) = modulo acceso + sezione visibile + permesso del ruolo). I dati arrivano da Supabase
 * con le regole RLS, quindi un riquadro nascosto non avrebbe comunque dati da mostrare.
 */
export function Dashboard() {
  const { kids, pay, absMon, can, role, courses, enrollments, invoices, school, costi } = useStore();
  const nav = useNavigate();
  const cloud = useCloud();
  const cls = useClasses();
  const { slots } = useMeetings();

  const weekday = todayWeekday();
  /** Il menù è dal lunedì al venerdì: nel fine settimana si mostra quello di lunedì. */
  const menuDay = weekday <= 5 ? MENU_WEEK[weekday - 1] : MENU_WEEK[0];
  const menuTitle = weekday <= 5 ? 'Menù di oggi' : 'Menù di lunedì';

  const showPresenze = can('presenze');
  const showCorsi = can('corsi') || can('fatturazione');
  const showColloqui = can('agenda') || can('colloqui');
  const showGiornata = can('diario');
  const showMenu = can('pasti');
  const showRette = can('rette');
  const showEconomico = can('economico');
  const showFatture = can('fatturazione');
  const showBambini = can('bambini');

  /** Riquadri delle presenze: per sezione, oppure per classe se la scuola usa solo le classi. */
  const groups = cls.structure === 'solo_classi'
    ? cls.classes.map((c) => ({ key: `c${c.id}`, sec: c.sec, tag: 'Classe', name: c.name, desc: '', all: kids.filter((k) => c.kidIds.includes(k.id)) }))
    : SECTION_IDS.map((id) => ({ key: id, sec: id, tag: SECTIONS[id].tag, name: SECTIONS[id].name, desc: SECTIONS[id].desc, all: kids.filter((k) => k.sec === id) }));

  // Corsi di oggi
  const todayCourses = showCorsi ? coursesOn(courses, weekday) : [];
  const enrolledIn = (cid: number) => kids.filter((k) => (enrollments[k.id] ?? []).includes(cid)).length;

  // Colloqui di oggi (l'Insegnante vede solo i suoi, come in Agenda)
  const today = meetingsToday();
  const teacherId = role === 'maestra' ? (cloud.role === 'staff' ? cloud.userId : loadMeTeacher()) : undefined;
  const todayMeetings = showColloqui
    ? slots.filter((s) => s.date === today && s.booking && s.booking.status !== 'rifiutato' && (!teacherId || slotOfTeacher(s, teacherId, cls)))
      .sort((a, b) => a.time.localeCompare(b.time))
    : [];
  const kidName = (id: number) => kids.find((k) => k.id === id)?.name ?? 'Bambino';

  // Rette del mese
  const dovuto = kids.reduce((a, k) => a + rettaOf(k), 0);
  const incassato = kids.reduce((a, k) => a + (pay[k.id] === 'paid' ? rettaOf(k) : 0), 0);
  const unpaid = kids.filter((k) => rettaOf(k) > 0 && pay[k.id] !== 'paid');
  const late = kids.filter((k) => pay[k.id] === 'late');

  // Economico
  const costTot = num(costi.personale) + num(costi.cucina) + num(costi.altri);
  const margin = dovuto - costTot;

  // Fatture: mesi dell'anno scolastico fino a oggi ancora da fatturare, e fatture emesse non ancora pagate
  const nowKey = realToday().slice(0, 7);
  const dueMonths = SCHOOL_MONTHS.filter((m) => m.key <= nowKey && !invoices[m.key]?.length);
  const nextMonth = dueMonths[dueMonths.length - 1];
  const toInvoice = nextMonth
    ? kids.map((k) => buildLines(k, enrollments[k.id] ?? [], courses, school, nextMonth.label).total).filter((t) => t > 0)
    : [];
  const lastIssuedKey = Object.keys(invoices).filter((k) => invoices[k]?.length).sort().pop();
  const lastIssued = lastIssuedKey ? invoices[lastIssuedKey] : [];
  /** "Da incassare" usa lo stato delle rette: serve anche il permesso Rette. */
  const openInvoices = showRette ? lastIssued.filter((i) => pay[i.kidId] !== 'paid') : [];

  const meals = kids.length - kids.filter((k) => absMon[k.id]).length;
  const hasTodo = showBambini || showMenu || showRette;
  const hasMoney = showRette || showEconomico || showFatture;

  return (
    <section className="stack" style={{ gap: 24 }}>
      {showPresenze && (
        <div className="grid3">
          {groups.map((g) => {
            const pres = g.all.filter((k) => k.present).length;
            return (
              <button key={g.key} className="section-card" onClick={() => nav('/presenze', { state: { sec: g.sec } })}>
                <span className={`badge ${g.sec ?? ''}`} style={{ alignSelf: 'flex-start' }}>{g.tag}</span>
                <span className="big" style={{ fontSize: 32 }}>{g.name}</span>
                {g.desc && <span className="muted small">{g.desc}</span>}
                <span style={{ fontSize: 17 }}><b>{pres}</b> presenti su {g.all.length}</span>
                <span className="bar"><span style={{ background: g.sec ? BAR[g.sec] : 'var(--navy)', width: (g.all.length ? Math.round((pres / g.all.length) * 100) : 0) + '%' }} /></span>
              </button>
            );
          })}
        </div>
      )}

      {hasMoney && (
        <div className="grid4">
          {showRette && (
            <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => nav('/rette')}>
              <div className="label">Rette incassate</div>
              <div className="big" style={{ fontSize: 32, color: 'var(--ok-fg)' }}>{eur(incassato)}</div>
              <div className="muted small">su {eur(dovuto)} del mese</div>
            </button>
          )}
          {showRette && (
            <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => nav('/rette')}>
              <div className="label">Da incassare</div>
              <div className="big" style={{ fontSize: 32 }}>{eur(dovuto - incassato)}</div>
              <div className="muted small">
                {unpaid.length} famiglie{late.length > 0 && <> · <span style={{ color: 'var(--bad-fg)', fontWeight: 700 }}>{late.length} in ritardo</span></>}
              </div>
            </button>
          )}
          {showEconomico && (
            <button className="card" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => nav('/economico')}>
              <div className="label">Margine del mese</div>
              <div className="big" style={{ fontSize: 32, color: margin >= 0 ? 'var(--ok-fg)' : 'var(--bad-fg)' }}>{eur(margin)}</div>
              <div className="muted small">ricavi {eur(dovuto)} · costi {eur(costTot)}</div>
            </button>
          )}
          {showFatture && (
            <button className="card sun" style={{ padding: 22, gap: 4, textAlign: 'left' }} onClick={() => nav('/fatturazione')}>
              <div className="label" style={{ color: 'var(--warn-fg)' }}>Fatture</div>
              {nextMonth ? (
                <>
                  <div className="big" style={{ fontSize: 32 }}>{toInvoice.length} da creare</div>
                  <div className="small" style={{ color: 'var(--warn-fg)' }}>
                    {nextMonth.label}: {eur(toInvoice.reduce((a, b) => a + b, 0))}
                    {dueMonths.length > 1 && <> · mancano anche {dueMonths.slice(0, -1).map((m) => m.label).join(', ')}</>}
                  </div>
                </>
              ) : (
                <>
                  <div className="big" style={{ fontSize: 32 }}>In pari</div>
                  <div className="small" style={{ color: 'var(--warn-fg)' }}>Tutti i mesi fino a oggi sono fatturati</div>
                </>
              )}
              {showRette && lastIssued.length > 0 && (
                <div className="small" style={{ color: 'var(--warn-fg)', fontWeight: 700 }}>
                  {openInvoices.length
                    ? `${openInvoices.length} di ${lastIssued[0].monthLabel} da incassare · ${eur(openInvoices.reduce((a, i) => a + i.total, 0))}`
                    : `Fatture di ${lastIssued[0].monthLabel} tutte incassate`}
                </div>
              )}
            </button>
          )}
        </div>
      )}

      {(showCorsi || showColloqui) && (
        <div className={showCorsi && showColloqui ? 'split' : 'stack'}>
          {showCorsi && (
            <div className="card" style={{ gap: 12 }}>
              <div className="row between wrap">
                <h2>I corsi di oggi</h2>
                <span className="muted small">{weekdayName(weekday)}</span>
              </div>
              {todayCourses.length === 0 && (
                <div className="muted">
                  Nessun corso {weekday <= 5 ? 'oggi' : 'nel fine settimana'}.
                  {can('corsi') && <> Scegli i giorni dei corsi nella pagina <button className="btn ghost" style={{ padding: 0, fontSize: 'inherit', minHeight: 0 }} onClick={() => nav('/corsi')}>Corsi</button>.</>}
                </div>
              )}
              {todayCourses.map((c) => {
                const forWho = courseFor(c, cls);
                const n = enrolledIn(c.id);
                return (
                  <div key={c.id} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0,1fr)', gap: 12 }}>
                    <span className="muted" style={{ fontWeight: 700 }}>{courseTime(c) || 'Orario da definire'}</span>
                    <span style={{ display: 'flex', flexDirection: 'column' }}>
                      <b>{c.name}</b>
                      <span className="muted small">
                        {[forWho, c.teacher, n ? `${n} ${n === 1 ? 'iscritto' : 'iscritti'}` : 'nessun iscritto'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {showColloqui && (
            <div className="card" style={{ gap: 12 }}>
              <div className="row between wrap">
                <h2>Colloqui di oggi</h2>
                <span className="muted small">{fmtDate(today)}</span>
              </div>
              {todayMeetings.length === 0 && <div className="muted">Nessun colloquio prenotato per oggi.</div>}
              {todayMeetings.map((s) => (
                <button key={s.id} className="todo" onClick={() => nav('/agenda')}>
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <span><b>{s.time}</b> · {kidName(s.booking!.kidId)}</span>
                    <span className="muted small">{[groupName(cls, s.sec, s.classId, s.booking!.kidId), s.teacherName].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={`badge ${BOOKING_META[s.booking!.status].cls}`}>{BOOKING_META[s.booking!.status].label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(showGiornata || hasTodo || showMenu) && (
        <div className={showGiornata && (hasTodo || showMenu) ? 'split' : 'stack'}>
          {showGiornata && (
            <div className="card" style={{ gap: 16 }}>
              <h2>La giornata</h2>
              {SCHEDULE.map((r) => (
                <div key={r.when} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0,1fr)', gap: 12 }}>
                  <span className="muted" style={{ fontWeight: 700 }}>{r.when}</span><span>{r.what}</span>
                </div>
              ))}
            </div>
          )}
          {(hasTodo || showMenu) && (
            <div className="stack">
              {hasTodo && (
                <div className="card" style={{ gap: 10 }}>
                  <h2>Da fare</h2>
                  {showBambini && <div className="todo"><span>Certificati medici in scadenza</span><span className="badge warn">3</span></div>}
                  {showBambini && <div className="todo"><span>Autorizzazioni giornata al maneggio</span><span className="badge info">7 mancanti</span></div>}
                  {showMenu && <button className="todo" onClick={() => nav('/pasti')}><span>Pasti di lunedì da confermare</span><span className="badge info">{meals}</span></button>}
                  {showRette && <button className="todo" onClick={() => nav('/rette')}><span>Rette da incassare</span><span className="badge bad">{unpaid.length}</span></button>}
                </div>
              )}
              {showMenu && (
                <div className="card" style={{ gap: 6 }}>
                  <h2 style={{ marginBottom: 4 }}>{menuTitle}</h2>
                  <div><span className="muted">Primo</span> · {menuDay.primo}</div>
                  <div><span className="muted">Secondo</span> · {menuDay.secondo}</div>
                  <div><span className="muted">Contorno</span> · {menuDay.contorno}</div>
                  <div><span className="muted">Frutta</span> · Di stagione</div>
                  <div className="muted small" style={{ marginTop: 4 }}>3 menù alternativi attivi per allergie e intolleranze</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!showPresenze && !hasMoney && !showCorsi && !showColloqui && !showGiornata && !hasTodo && !showMenu && (
        <div className="card muted">Per il tuo ruolo non ci sono ancora riquadri da mostrare: i moduli accesi e i permessi li decide l’Amministratore.</div>
      )}
    </section>
  );
}
