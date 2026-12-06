import { useState, type InputHTMLAttributes } from 'react';

/** Campo password con l'occhio per mostrarla o nasconderla mentre si scrive. */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  const { style, className, ...rest } = props;
  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <input {...rest} className={className ?? 'input'} type={show ? 'text' : 'password'}
        autoCapitalize="none" spellCheck={false} style={{ width: '100%', boxSizing: 'border-box', paddingRight: 48, ...style }} />
      <button type="button" onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Nascondi password' : 'Mostra password'} aria-pressed={show} title={show ? 'Nascondi password' : 'Mostra password'}
        style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 40, height: 40, display: 'grid', placeItems: 'center',
          border: 0, background: 'transparent', color: 'var(--muted, #6b7280)', cursor: 'pointer', borderRadius: 999, padding: 0 }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {show && <line x1="3" y1="3" x2="21" y2="21" />}
        </svg>
      </button>
    </div>
  );
}
