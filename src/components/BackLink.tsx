import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Breadcrumb-style back navigation — rendered top-left, above the page header,
 *  so navigation stays on the left and page actions stay on the right. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="back-link" to={to}>← {children}</Link>
  );
}
