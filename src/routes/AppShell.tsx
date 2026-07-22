import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { KitchenSidebar } from "../components/KitchenSidebar";

export function AppShell() {
  const { activeKitchenId, activeKitchenName } = useKitchen();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setDrawerOpen(false), [location.pathname, location.search]);

  return (
    <div className={"app-shell" + (drawerOpen ? " drawer-open" : "")}>
      {/* Mobile-only bar: menu toggle + brand. Hidden on desktop. */}
      <header className="mobilebar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          ☰
        </button>
        <strong className="brand">🍳 {activeKitchenName ?? "Meal Planner"}</strong>
      </header>

      <aside className="app-sidebar">
        <KitchenSidebar onNavigate={() => setDrawerOpen(false)} />
      </aside>
      {/* Scrim behind the mobile drawer. */}
      <div
        className="drawer-scrim"
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      {/* Remount detail when switching kitchens so per-kitchen state can't leak. */}
      <main className="app-detail" key={activeKitchenId ?? "none"}>
        <div className="content">
          <Suspense fallback={<div className="muted">Loading…</div>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
