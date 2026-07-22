import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";

export const PENDING_JOIN_CODE_KEY = "pendingJoinCode";

/** Landing for shared invite links (meals.aftline.com/join?code=…). Public:
 *  remembers the code, then routes by auth state — sign up first if needed;
 *  the code survives the login/email-confirm detour via localStorage. */
export function JoinLinkPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session, loading: authLoading } = useAuth();
  const { memberships, loading: kitchenLoading } = useKitchen();

  useEffect(() => {
    const code = params.get("code")?.trim().toUpperCase() ?? "";
    if (code) localStorage.setItem(PENDING_JOIN_CODE_KEY, code);
    if (authLoading) return;
    if (!session) {
      navigate("/login", { replace: true });
      return;
    }
    if (kitchenLoading) return;
    if (memberships.length === 0) {
      navigate("/onboarding", { replace: true });
    } else {
      navigate(code ? `/settings/join?code=${code}` : "/settings/join", {
        replace: true,
      });
    }
  }, [params, session, authLoading, kitchenLoading, memberships, navigate]);

  return (
    <div className="center">
      <p className="muted">Opening your invite…</p>
    </div>
  );
}
