import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { DEMO_CHILD_ID, INITIAL_DIARY, INITIAL_DIARY_FLAGS, INITIAL_KIDS, NO_DIARY_FLAGS, INITIAL_NOTICES, INITIAL_PAY, noticeVisibleTo, useCloud, useIssuedInvoices, type DiaryEntry, type Invoice, type DiaryFlags, type Kid, type Notice } from '@nestin/shared';

interface Absence { day: string; reason: string }

interface Store {
  child: Kid;
  /** Figli della famiglia collegata (più di uno: si sceglie in alto) */
  kids: Kid[];
  selectChild: (id: number) => void;
  diary: DiaryEntry[];
  diaryFlags: DiaryFlags;
  notices: Notice[];
  done: Record<number, boolean>;
  markDone: (id: number) => void;
  absence: Absence | null;
  sendAbsence: (a: Absence) => void;
  clearAbsence: () => void;
  paid: boolean;
  pay: () => void;
  /** Fatture emesse dalla segreteria per questo bambino, dalla più recente */
  invoices: Invoice[];
  /** Mesi (AAAA-MM) con una fattura arrivata mentre l'app era aperta e non ancora vista */
  newInvoices: string[];
  markInvoicesSeen: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error('StoreProvider mancante');
  return c;
}

/** Stato in memoria (le fatture invece arrivano da NestIN). Quando ci sarà un backend, questo è il punto da sostituire con le chiamate API. */
export function StoreProvider({ children }: { children: ReactNode }) {
  /** Famiglia collegata a Supabase: il suo bambino; altrimenti la famiglia demo. */
  const cloud = useCloud();
  const familyKids = cloud.role === 'family' && cloud.kidIds.length ? cloud.kidIds : [DEMO_CHILD_ID];
  const kids = INITIAL_KIDS.filter((k) => familyKids.includes(k.id));
  const [picked, setPicked] = useState<number | null>(null);
  const childId = picked != null && familyKids.includes(picked) ? picked : familyKids[0];
  const child = INITIAL_KIDS.find((k) => k.id === childId) ?? INITIAL_KIDS.find((k) => k.id === DEMO_CHILD_ID)!;
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [absence, setAbsence] = useState<Absence | null>(null);
  const [paid, setPaid] = useState(INITIAL_PAY[child.id] === 'paid');
  /** Condivise con NestIN: quando la segreteria emette le fatture, compaiono qui senza ricaricare. */
  const { invoices: issued } = useIssuedInvoices();
  const invoices = useMemo(
    () => Object.keys(issued).sort().reverse().flatMap((m) => issued[m].filter((i) => i.kidId === child.id)),
    [issued, child.id]
  );
  const [seen, setSeen] = useState<string[]>(() => invoices.map((i) => i.monthKey));
  const newInvoices = invoices.map((i) => i.monthKey).filter((m) => !seen.includes(m));

  const value = useMemo<Store>(
    () => ({
      child,
      kids: kids.length ? kids : [child],
      selectChild: setPicked,
      diary: INITIAL_DIARY[child.id] ?? [],
      diaryFlags: INITIAL_DIARY_FLAGS[child.id] ?? NO_DIARY_FLAGS,
      notices: INITIAL_NOTICES.filter((n) => noticeVisibleTo(n.target, child.sec)),
      done,
      markDone: (id) => setDone((d) => ({ ...d, [id]: true })),
      absence,
      sendAbsence: setAbsence,
      clearAbsence: () => setAbsence(null),
      paid,
      pay: () => setPaid(true),
      invoices,
      newInvoices,
      markInvoicesSeen: () => setSeen(invoices.map((i) => i.monthKey))
    }),
    [child, familyKids.join(','), done, absence, paid, invoices, seen]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
