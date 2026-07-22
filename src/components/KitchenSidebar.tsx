import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";
import { listRecipes, listWeekPlans } from "../lib/data";
import { addDaysISO, comingFridayUTC, weekLabel } from "../lib/week";
import type { Recipe } from "../lib/types";

const NEARBY = [-2, -1, 0, 1]; // weeks relative to the current one
const REL: Record<number, string> = {
  [-2]: "2 wks ago",
  [-1]: "last week",
  [0]: "this week",
  [1]: "next",
};
const RECENTS = 6;

/** Sort key for "recent": most-recently-used first, then most-recently-added. */
function recency(r: Recipe): string {
  return (r.last_used_at ?? "") + "|" + r.created_at;
}

function FunnelIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 3h12l-4.5 5.5V13L6.5 11V8.5L2 3z" />
    </svg>
  );
}

export function KitchenSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const {
    activeKitchenId,
    activeKitchenName,
    memberships,
    setActiveKitchen,
  } = useKitchen();
  const location = useLocation();

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [plannedWeeks, setPlannedWeeks] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!activeKitchenId) return;
    let cancelled = false;
    Promise.all([
      listRecipes(activeKitchenId),
      listWeekPlans(activeKitchenId, 30),
    ])
      .then(([rs, weeks]) => {
        if (cancelled) return;
        setRecipes(rs);
        setPlannedWeeks(new Set(weeks.map((w) => w.week_of)));
      })
      .catch(() => {/* sidebar is best-effort — never block the app */});
    return () => {
      cancelled = true;
    };
  }, [activeKitchenId]);

  const currentWeek = comingFridayUTC();
  const weeks = NEARBY.map((i) => ({
    iso: addDaysISO(currentWeek, i * 7),
    rel: REL[i],
  }));

  // Which week the plan/grocery detail is currently showing.
  const activeWeek = useMemo(() => {
    if (!location.pathname.startsWith("/plan")) return null;
    const w = new URLSearchParams(location.search).get("week");
    return w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : currentWeek;
  }, [location.pathname, location.search, currentWeek]);

  const onGrocery = location.pathname === "/plan/grocery";

  const recent = useMemo(
    () =>
      [...recipes]
        .sort((a, b) => recency(b).localeCompare(recency(a)))
        .slice(0, RECENTS),
    [recipes],
  );

  const weekHref = (iso: string, grocery = false) => {
    const base = grocery ? "/plan/grocery" : "/plan";
    return iso === currentWeek ? base : `${base}?week=${iso}`;
  };

  return (
    <div className="sidebar">
      <div className="sb-kitchen">
        <span aria-hidden="true">🍳</span>
        {memberships.length > 1
          ? (
            <select
              className="sb-switcher"
              value={activeKitchenId ?? ""}
              onChange={(e) => setActiveKitchen(e.target.value)}
              aria-label="Switch kitchen"
            >
              {memberships.map((m) => (
                <option key={m.kitchenId} value={m.kitchenId}>
                  {m.kitchenName}
                </option>
              ))}
            </select>
          )
          : <span className="sb-name">{activeKitchenName ?? "Kitchen"}</span>}
      </div>

      <nav className="sb-nav" onClick={onNavigate}>
        <div className="sb-sec">Plan</div>
        {weeks.map((w) => (
          <NavLink
            key={w.iso}
            to={weekHref(w.iso)}
            // Function form so react-router's pathname-only match doesn't mark
            // every /plan link active — our activeWeek tracks the ?week= query.
            className={() =>
              "sb-item" +
              (!onGrocery && activeWeek === w.iso ? " active" : "")}
          >
            <span className="sb-truncate">{weekLabel(w.iso)}</span>
            {plannedWeeks.has(w.iso) && (
              <span className="sb-dot" title="Has a plan" />
            )}
            <span className="sb-rel">{w.rel}</span>
          </NavLink>
        ))}
        <NavLink
          to={weekHref(currentWeek, true)}
          className={() => "sb-item accent" + (onGrocery ? " active" : "")}
        >
          <span className="sb-truncate">Grocery</span>
          <span className="sb-rel">this week</span>
        </NavLink>

        <div className="sb-sec">
          Recipes
          <Link
            to="/recipes"
            className="sb-sec-action"
            aria-label="Filter all recipes"
            title="Filter all recipes"
          >
            <FunnelIcon />
          </Link>
        </div>
        {recent.map((r) => (
          <NavLink
            key={r.id}
            to={`/recipes/${r.id}`}
            className={({ isActive }) => "sb-item" + (isActive ? " active" : "")}
          >
            {r.is_favorite && <span className="star" aria-hidden="true">★</span>}
            <span className="sb-truncate">{r.title}</span>
          </NavLink>
        ))}
        <NavLink
          to="/recipes"
          end
          className={({ isActive }) =>
            "sb-item sb-all" + (isActive ? " active" : "")}
        >
          All recipes →
        </NavLink>

        <div className="sb-sec">&nbsp;</div>
        <NavLink
          to="/settings"
          className={({ isActive }) => "sb-item" + (isActive ? " active" : "")}
        >
          <span>Settings</span>
        </NavLink>
      </nav>

      <div className="sb-account">
        <span className="sb-truncate muted small">{user?.email}</span>
        <button type="button" className="link" onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
