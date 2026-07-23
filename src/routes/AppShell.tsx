import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { useFocusTrap } from "../lib/useFocusTrap";
import { KitchenSidebar } from "../components/KitchenSidebar";

export function AppShell() {
  const { activeKitchenId, activeKitchenName } = useKitchen();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The sidebar is a slide-in drawer only below 860px (matches the CSS). On
  // desktop it's always visible, so it must never be inert or focus-trapped.
  const [isMobile, setIsMobile] = useState(
    () => globalThis.matchMedia?.("(max-width: 860px)").matches ?? false,
  );
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const mq = globalThis.matchMedia("(max-width: 860px)");
    const onChange = () => {
      setIsMobile(mq.matches);
      // Crossing to desktop: the drawer becomes the always-visible sidebar, so
      // clear the drawer-open state (and its trap) rather than leaving it stale.
      if (!mq.matches) setDrawerOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setDrawerOpen(false), [location.pathname, location.search]);

  // While open on mobile: trap focus in the drawer, Escape closes it, and focus
  // returns to the toggle on close. While closed on mobile the drawer is off
  // screen but still in the DOM — `inert` (below) keeps it out of tab/SR order.
  useFocusTrap(sidebarRef, isMobile && drawerOpen, () => setDrawerOpen(false));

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

      <aside
        className="app-sidebar"
        ref={sidebarRef}
        tabIndex={-1}
        // Off-screen closed drawer must not be reachable by keyboard / SR.
        inert={isMobile && !drawerOpen}
        aria-hidden={isMobile && !drawerOpen ? true : undefined}
      >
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
