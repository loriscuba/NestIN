import { BOOKING_META, useAutoConfirm, useChangeDays } from '@nestin/shared';
import { openInstallGuide, useInstall } from '../install';

/**
 * Guida per il genitore: come si prenota il colloquio con la maestra, passo passo,
 * con piccole anteprime dello schermo. Si apre dall'accesso (prima di avere il codice)
 * e da dentro l'app (menu Account, pagina Colloqui).
 */
export function Guida({ onBack, backLabel = 'Indietro', onDemo }: { onBack: () => void; backLabel?: string; onDemo?: () => void }) {
  const inst = useInstall();
  const [changeDays] = useChangeDays();
  const [autoConfirm] = useAutoConfirm();
  return (
    <>
      <button type="button" className="back" onClick={onBack}>← {backLabel}</button>
      <div>
        <h1 style={{ fontSize: 26 }}>Come si prenota il colloquio</h1>
        <div className="muted" style={{ marginTop: 6 }}>Bastano pochi tocchi. Ecco cosa vedrete, passo per passo.</div>
      </div>

      <Step n={1} title="Entrate con il codice famiglia">
        La scuola vi dà un codice di 8 lettere e numeri (o un link che lo contiene). Scrivetelo una volta sola: il telefono resta collegato. Lo stesso codice vale anche per l’altro genitore.
        <div className="mock">
          <div className="mock-input">K7MQ-3XPA</div>
          <div className="mock-btn primary">Entra</div>
        </div>
      </Step>

      <Step n={2} title="Scegliete un orario libero">
        Nella pagina <b>Colloqui</b> trovate gli orari che la maestra del vostro bambino ha aperto. Se volete, scrivete l’argomento, poi toccate l’orario che preferite.
        <div className="mock">
          <div className="mock-label">Orari disponibili</div>
          <div className="mock-input muted-text">Argomento (facoltativo)</div>
          <div className="mock-btn">mar 15 dic · 16:30 (15 min)</div>
          <div className="mock-btn tap">mar 15 dic · 16:45 (15 min) <span aria-hidden>👆</span></div>
        </div>
      </Step>

      {autoConfirm ? (
        <Step n={3} title="Il colloquio è confermato">
          La prenotazione è confermata subito e compare in alto. Con le notifiche attive vi arriva anche un avviso di conferma.
          <div className="mock">
            <div className="mock-label">La vostra prenotazione</div>
            <b>mar 15 dic · 16:45 (15 min)</b>
            <div className="row wrap" style={{ gap: 6 }}>
              <span className={`badge ${BOOKING_META.confermato.cls}`}>{BOOKING_META.confermato.label}</span>
            </div>
          </div>
          Se poi la maestra non potesse, vi avvisiamo noi: scegliete semplicemente un altro orario.
        </Step>
      ) : (
        <Step n={3} title="Aspettate la conferma della maestra">
          La prenotazione compare in alto come richiesta. Quando la maestra la conferma, lo stato cambia e, con le notifiche attive, vi arriva un avviso.
          <div className="mock">
            <div className="mock-label">La vostra prenotazione</div>
            <b>mar 15 dic · 16:45 (15 min)</b>
            <div className="row wrap" style={{ gap: 6 }}>
              <span className={`badge ${BOOKING_META.attesa.cls}`}>{BOOKING_META.attesa.label}</span>
              <span aria-hidden>→</span>
              <span className={`badge ${BOOKING_META.confermato.cls}`}>{BOOKING_META.confermato.label}</span>
            </div>
          </div>
          Se la maestra non può, vedete un avviso rosso: scegliete semplicemente un altro orario.
        </Step>
      )}

      <Step n={4} title="Ricevete il promemoria">
        Due giorni prima del colloquio vi mandiamo un promemoria sul telefono. Servono le notifiche attive (su iPhone anche l’app installata).
        <div className="mock mock-notif">
          <img className="mock-icon" src="icon-192.png" alt="" />
          <div>
            <b>Colloquio tra 2 giorni</b>
            <div className="small">Martedì 15 dicembre alle 16:45 con la maestra.</div>
          </div>
        </div>
      </Step>

      <Step n={5} title="Serve cambiare?">
        Toccate <b>Modifica</b> per scegliere un altro orario o <b>Annulla</b> per liberarlo, fino a {changeDays} {changeDays === 1 ? 'giorno' : 'giorni'} prima. Dopo, contattate la scuola.
        <div className="mock row" style={{ gap: 8 }}>
          <div className="mock-btn" style={{ flex: 1 }}>Modifica</div>
          <div className="mock-btn" style={{ flex: 1 }}>Annulla</div>
        </div>
      </Step>

      {!inst.installed && (
        <div className="pcard" style={{ background: 'var(--warn-bg)', border: 0 }}>
          <b>Consiglio: installate NestApp</b>
          <div className="small">Così la ritrovate con un tocco e ricevete i promemoria.</div>
          <button className="pbtn primary" onClick={openInstallGuide}>Come installarla</button>
        </div>
      )}
      {onDemo && (
        <div className="pcard">
          <b>Volete provare prima?</b>
          <div className="small muted">La demo usa dati di esempio: potete prenotare e annullare senza toccare niente di vero.</div>
          <button className="pbtn outline" onClick={onDemo}>Prova la demo</button>
        </div>
      )}
      <button className="pbtn primary" onClick={onBack}>{backLabel}</button>
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="pcard guide-step" aria-labelledby={`step-${n}`}>
      <div className="row" style={{ gap: 10 }}>
        <span className="step-n" aria-hidden>{n}</span>
        <h2 id={`step-${n}`} style={{ fontSize: 19 }}>{title}</h2>
      </div>
      <div className="guide-text">{children}</div>
    </section>
  );
}
