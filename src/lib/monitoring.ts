// Optional client-side error monitoring. A Sentry *client* DSN is a PUBLIC key
// (RLS is what protects data), so it's safe in the web env — but it's entirely
// opt-in: with no VITE_SENTRY_DSN set, every export here is a complete no-op and
// the app builds/runs identically. The Sentry SDK is DYNAMICALLY imported, so it
// only enters the bundle (as a separate lazy chunk) when a DSN turns it on.

type Ctx = Record<string, unknown>;

let capture: ((e: unknown, ctx?: Ctx) => void) | null = null;
let ready = false;
// Errors thrown before the async SDK finishes loading are held briefly, then
// flushed once it's ready. Bounded so a misconfiguration can't leak memory.
const pending: { e: unknown; ctx?: Ctx }[] = [];
const MAX_PENDING = 25;

/** Initialize monitoring once, at app startup. Safe to call with no DSN (no-op).
 *  Never throws — a monitoring failure must not take down the app. */
export async function initMonitoring(): Promise<void> {
  if (ready) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) {
    ready = true;
    pending.length = 0;
    return;
  }
  try {
    const Sentry = await import("@sentry/react");
    // Strip query strings before anything leaves the browser: Supabase REST URLs
    // carry row filters like ?kitchen_id=eq.<uuid> and the SPA URL carries ?week=
    // — sendDefaultPii:false does NOT scrub those, so we do it explicitly.
    const stripQuery = (u: unknown) =>
      typeof u === "string" ? u.split("?")[0] : u;
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      // Errors only — no performance tracing / session replay (free-tier friendly,
      // no extra payload). Sentry.init also installs global window.onerror /
      // unhandledrejection handlers, so stray async errors are covered too.
      tracesSampleRate: 0,
      sendDefaultPii: false,
      // Don't record app console output as breadcrumbs — it can echo user data.
      integrations: [Sentry.breadcrumbsIntegration({ console: false })],
      beforeBreadcrumb(crumb) {
        // fetch/xhr/navigation breadcrumbs carry URLs with identifier query strings.
        if (crumb.data) {
          if ("url" in crumb.data) crumb.data.url = stripQuery(crumb.data.url);
          if ("to" in crumb.data) crumb.data.to = stripQuery(crumb.data.to);
          if ("from" in crumb.data) crumb.data.from = stripQuery(crumb.data.from);
        }
        return crumb;
      },
      beforeSend(event) {
        // The page URL (route + ?week=/ids) rides along on event.request.url.
        if (event.request?.url) {
          event.request.url = stripQuery(event.request.url) as string;
        }
        return event;
      },
    });
    capture = (e, ctx) => {
      if (ctx) {
        Sentry.withScope((scope) => {
          scope.setExtras(ctx);
          Sentry.captureException(e);
        });
      } else {
        Sentry.captureException(e);
      }
    };
    ready = true;
    for (const p of pending) capture(p.e, p.ctx);
    pending.length = 0;
  } catch {
    // SDK failed to load — degrade to a silent no-op rather than crash the app.
    ready = true;
    pending.length = 0;
  }
}

/** Report a caught error. No-op unless a DSN configured monitoring. Never throws. */
export function captureError(e: unknown, ctx?: Ctx): void {
  try {
    if (capture) capture(e, ctx);
    else if (!ready && pending.length < MAX_PENDING) pending.push({ e, ctx });
  } catch {
    // reporting must never surface an error of its own
  }
}
