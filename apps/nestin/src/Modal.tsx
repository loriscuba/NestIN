import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Finestra modale basata su <dialog> nativo: su telefono si apre come foglio dal basso
 * a tutta larghezza, su desktop centrata. Si chiude con la X, con Esc e toccando fuori.
 * Il contenuto scorre all'interno, la pagina sotto resta ferma.
 */
export function Modal({ open, onClose, title, children, labelledBy, wide }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  labelledBy?: string;
  /** Finestra più larga su PC, per i moduli con molti campi */
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      d.scrollTop = 0;
      const body = d.querySelector('.modal-body');
      if (body) body.scrollTop = 0;
    } else if (!open && d.open) d.close();
  }, [open]);

  // Blocca lo scorrimento della pagina sotto mentre la finestra è aperta
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => { html.style.overflow = prev; };
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Esc: lo stato lo decide la pagina, quindi non lasciamo chiudere il dialog da solo
    const onCancel = (e: Event) => { e.preventDefault(); closeRef.current(); };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, []);

  const titleId = labelledBy ?? 'modal-title';
  return (
    <dialog
      ref={ref}
      className={wide ? 'modal modal-wide' : 'modal'}
      aria-labelledby={titleId}
      // Tocco fuori dal riquadro: il click arriva al <dialog> stesso (lo sfondo)
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {open && (
        <div className="modal-box">
          <div className="modal-head">
            <span className="modal-grip" aria-hidden="true" />
            <div id={titleId} className="modal-title">{title}</div>
            <button type="button" className="modal-x" onClick={onClose} aria-label="Chiudi">
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
            </button>
          </div>
          <div className="modal-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}
