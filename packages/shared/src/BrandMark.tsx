import logoUrl from './logo.png';
import { SCHOOL } from './data';

/** Logo della scuola (Pingu's English) con nome e località. */
export function BrandMark({ height = 52 }: { height?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <img src={logoUrl} alt="" width={height} height={height} style={{ display: 'block' }} />
      <div style={{ fontFamily: "'Baloo 2', sans-serif", fontWeight: 700, fontSize: 18, lineHeight: 1.1, color: '#17305E' }}>
        {SCHOOL.short}
        <div style={{ fontFamily: "'Nunito Sans', sans-serif", fontWeight: 600, fontSize: 12, color: '#5B5247' }}>{SCHOOL.city}</div>
      </div>
    </div>
  );
}
