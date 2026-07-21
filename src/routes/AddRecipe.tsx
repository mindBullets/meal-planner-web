import { Link } from "react-router-dom";

// Placeholder — the manual Add Recipe form (title, servings, kind, meal-slot tags,
// ingredient rows with catalog search + unit→canonical, steps, macros → the
// 3-insert save spine) is the next build step, followed by URL import review.
export function AddRecipePage() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Add recipe</h1>
        <Link className="btn secondary" to="/recipes">← Back</Link>
      </div>
      <div className="empty">
        <p>The recipe form is the next screen I'm building.</p>
      </div>
    </div>
  );
}
