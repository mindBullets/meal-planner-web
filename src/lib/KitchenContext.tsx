import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { listMyMemberships, type Membership } from "./data";

const PREF_KEY = "preferredKitchenId";

interface KitchenState {
  loading: boolean;
  memberships: Membership[];
  activeKitchenId: string | null;
  activeMemberId: string | null;
  activeKitchenName: string | null;
  setActiveKitchen: (kitchenId: string) => void;
  /** Re-query memberships (after create/join). Returns the fresh list. */
  refresh: () => Promise<Membership[]>;
}

const KitchenCtx = createContext<KitchenState | null>(null);

export function KitchenProvider({ children }: { children: ReactNode }) {
  const { user, session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeKitchenId, setActiveKitchenId] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<Membership[]> => {
    if (!user) {
      setMemberships([]);
      setActiveKitchenId(null);
      return [];
    }
    const mems = await listMyMemberships(user.id);
    setMemberships(mems);
    setActiveKitchenId((prev) => {
      if (prev && mems.some((m) => m.kitchenId === prev)) return prev;
      const pref = localStorage.getItem(PREF_KEY);
      if (pref && mems.some((m) => m.kitchenId === pref)) return pref;
      return mems[0]?.kitchenId ?? null;
    });
    return mems;
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    if (!session) {
      setMemberships([]);
      setActiveKitchenId(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    refresh()
      .catch(() => {/* surfaced by callers; keep the app rendering */})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session, refresh]);

  const setActiveKitchen = (kitchenId: string) => {
    localStorage.setItem(PREF_KEY, kitchenId);
    setActiveKitchenId(kitchenId);
  };

  const active = memberships.find((m) => m.kitchenId === activeKitchenId) ?? null;

  return (
    <KitchenCtx.Provider
      value={{
        loading,
        memberships,
        activeKitchenId,
        activeMemberId: active?.memberId ?? null,
        activeKitchenName: active?.kitchenName ?? null,
        setActiveKitchen,
        refresh,
      }}
    >
      {children}
    </KitchenCtx.Provider>
  );
}

export function useKitchen(): KitchenState {
  const ctx = useContext(KitchenCtx);
  if (!ctx) throw new Error("useKitchen must be used within KitchenProvider");
  return ctx;
}
