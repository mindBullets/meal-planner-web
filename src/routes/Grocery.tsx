import { Link } from "react-router-dom";

// Placeholder — the grocery list (read the stored array, edit quantities, "have it"
// removal, whole-list save, unit-system display) lands with the plan build step.
export function GroceryPage() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Grocery list</h1>
        <Link className="btn secondary" to="/plan">← Back to plan</Link>
      </div>
      <div className="empty">
        <p>The grocery list is coming with the plan screen.</p>
      </div>
    </div>
  );
}
