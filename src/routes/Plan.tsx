// Placeholder — the weekly-plan view (read-not-generate, generate on first visit,
// render slots + portions + reconciliation, approve, swap) is the next build step.
export function PlanPage() {
  return (
    <div className="page">
      <h1>This week</h1>
      <div className="empty">
        <p>The weekly plan is the next screen I'm building.</p>
        <p className="muted">
          It'll read this week's plan, generate one on your first visit, show each
          meal and per-person portions, and let you swap meals and approve.
        </p>
      </div>
    </div>
  );
}
