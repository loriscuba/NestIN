import nestinLogoUrl from './nestin-logo.png';
import logoUrl from './logo.png';
import { SCHOOL } from './data';

/** Logo dell'app (NestIN) con accanto il solo logo della scuola (Pingu's English). */
export function BrandMark({ height = 52 }: { height?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <img src={nestinLogoUrl} alt="NestIN" width={height} height={height} style={{ display: 'block' }} />
      <img src={logoUrl} alt={SCHOOL.short} title={`${SCHOOL.short} · ${SCHOOL.city}`} width={height} height={height} style={{ display: 'block' }} />
    </div>
  );
}
