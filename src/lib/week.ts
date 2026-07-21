// Week-key helper. MUST stay bit-identical to generate-plan/index.ts comingFriday()
// — the plan read queries `week_of = comingFridayUTC()` and generation defaults to
// its own key; a 1-day skew silently produces "no plan → regenerate" loops. We
// centralize it here AND pass the result explicitly to generate-plan (see functions.ts).

/** Coming Friday in UTC, or today if today is Friday (YYYY-MM-DD). */
export function comingFridayUTC(now: Date = new Date()): string {
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/** ISO date (YYYY-MM-DD) + n days, in UTC. */
export function addDaysISO(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Friendly label for a week key, e.g. "Week of Fri, Jul 24". */
export function weekLabel(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
