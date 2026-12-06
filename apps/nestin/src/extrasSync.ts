import { useEffect, useState } from 'react';
import { subscribeTables, supabase, useCloud, type BillingExtra, type MonthRange } from '@nestin/shared';

/** Esempio per la demo senza server: esame di gennaio per i bambini più grandi. */
const DEMO_EXTRAS: BillingExtra[] = [
  { id: 1, kind: 'gruppo', name: 'Esame Cambridge Starter', descr: 'Esame Cambridge Starter del 16 gennaio 2027', amount: 95, monthKey: '2027-01', date: '2027-01-16', separate: false, kidIds: [11, 13, 14] }
];

type Row = {
  id: number; kind: BillingExtra['kind']; name: string; descr: string; amount: number | string; month_key: string;
  service_date: string | null; separate: boolean; copied_from: number | null; billing_extra_kids: { kid_id: number }[];
};
const fromRow = (r: Row): BillingExtra => ({
  id: r.id, kind: r.kind, name: r.name, descr: r.descr, amount: Number(r.amount), monthKey: r.month_key,
  date: r.service_date ?? undefined, separate: r.separate, copiedFrom: r.copied_from ?? undefined,
  kidIds: r.billing_extra_kids.map((k) => k.kid_id).sort((a, b) => a - b)
});

export type ExtraDraft = Omit<BillingExtra, 'id'> & { id?: number };

/**
 * Prestazioni una tantum, voci manuali e pagamenti in tranche.
 * Personale con Fatturazione: su Supabase (in tempo reale). Demo senza server: in memoria.
 */
export function useBillingExtras(manage: boolean) {
  const cloud = useCloud();
  const live = cloud.role === 'staff' && manage && !!supabase;
  const [extras, setExtras] = useState<BillingExtra[]>(DEMO_EXTRAS);
  const [plans, setPlans] = useState<Record<number, MonthRange[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!live) { setExtras(DEMO_EXTRAS); setPlans({}); return; }
    let alive = true;
    const fetchAll = async () => {
      const sb = supabase!;
      const [x, p] = await Promise.all([
        sb.from('billing_extras').select('id, kind, name, descr, amount, month_key, service_date, separate, copied_from, billing_extra_kids(kid_id)').order('month_key').order('id'),
        sb.from('billing_plans').select('kid_id, ranges')
      ]);
      if (!alive) return;
      if (x.error || p.error) { setError('Supabase non risponde: non riesco a leggere le prestazioni una tantum. Riprova tra poco.'); return; }
      setExtras((x.data as unknown as Row[]).map(fromRow));
      setPlans(Object.fromEntries(p.data.filter((r) => (r.ranges as MonthRange[]).length).map((r) => [r.kid_id, r.ranges as MonthRange[]])));
      setError(null);
    };
    void fetchAll();
    const off = subscribeTables('extras', ['billing_extras', 'billing_extra_kids', 'billing_plans'], () => void fetchAll());
    return () => { alive = false; off(); };
  }, [live, cloud.userId, reload]);

  const fail = (what: string) => { setError(`Non sono riuscito a salvare ${what} su Supabase: riprova.`); setReload((n) => n + 1); };

  /** Crea o modifica una prestazione (con i suoi bambini). Restituisce l'id, oppure null se non è riuscito. */
  const saveExtra = async (d: ExtraDraft): Promise<number | null> => {
    const kidIds = [...new Set(d.kidIds)];
    if (!live) {
      const id = d.id ?? Math.max(0, ...extras.map((x) => x.id)) + 1;
      const next: BillingExtra = { ...d, id, kidIds };
      setExtras((xs) => (xs.some((x) => x.id === id) ? xs.map((x) => (x.id === id ? next : x)) : [...xs, next]));
      return id;
    }
    const sb = supabase!;
    const row = {
      kind: d.kind, name: d.name.trim(), descr: d.descr.trim(), amount: d.amount, month_key: d.monthKey,
      service_date: d.date || null, separate: d.separate, copied_from: d.copiedFrom ?? null
    };
    const r = d.id
      ? await sb.from('billing_extras').update(row).eq('id', d.id).select('id').single()
      : await sb.from('billing_extras').insert(row).select('id').single();
    if (r.error || !r.data) { fail('la prestazione'); return null; }
    const id = r.data.id as number;
    const del = sb.from('billing_extra_kids').delete().eq('extra_id', id);
    const delRes = kidIds.length ? await del.not('kid_id', 'in', `(${kidIds.join(',')})`) : await del;
    if (delRes.error) { fail('i bambini della prestazione'); return null; }
    if (kidIds.length) {
      const k = await sb.from('billing_extra_kids').upsert(kidIds.map((kid_id) => ({ extra_id: id, kid_id })), { ignoreDuplicates: true });
      if (k.error) { fail('i bambini della prestazione'); return null; }
    }
    setError(null);
    setReload((n) => n + 1);
    return id;
  };

  const removeExtra = async (id: number) => {
    setExtras((xs) => xs.filter((x) => x.id !== id));
    if (!live) return;
    const { error: e } = await supabase!.from('billing_extras').delete().eq('id', id);
    if (e) fail('la cancellazione');
  };

  /** Tranche di pagamento di un bambino ([] = paga mese per mese). */
  const setPlan = async (kidId: number, ranges: MonthRange[]) => {
    setPlans((p) => { const n = { ...p }; if (ranges.length) n[kidId] = ranges; else delete n[kidId]; return n; });
    if (!live) return;
    const sb = supabase!;
    const r = ranges.length
      ? await sb.from('billing_plans').upsert({ kid_id: kidId, ranges, updated_at: new Date().toISOString() })
      : await sb.from('billing_plans').delete().eq('kid_id', kidId);
    if (r.error) fail('le tranche di pagamento');
  };

  return { extras, plans, saveExtra, removeExtra, setPlan, error };
}
