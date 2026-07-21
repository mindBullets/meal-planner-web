import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";

const TABS = [
  { to: "/plan", label: "Plan" },
  { to: "/recipes", label: "Recipes" },
  { to: "/settings", label: "Settings" },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const { activeKitchenId, activeKitchenName } = useKitchen();

  return (
    <div className="shell">
      <header className="topbar">
        <strong className="brand">🍳 {activeKitchenName ?? "Meal Planner"}</strong>
        <nav className="tabs">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              className={({ isActive }) => "tab" + (isActive ? " active" : "")}
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
        <div className="spacer" />
        <span className="muted small">{user?.email}</span>
        <button className="link" onClick={signOut}>Sign out</button>
      </header>
      {/* Remount page content when switching kitchens so per-kitchen state can't leak. */}
      <main className="content" key={activeKitchenId ?? "none"}>
        <Suspense fallback={<div className="muted">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
