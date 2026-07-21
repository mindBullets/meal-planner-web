// Curated import allowlist — mirrors supabase/functions/import-recipe/parse.ts.
// Used only for pre-flight UX; the server re-validates and returns
// url_not_supported regardless, so this list is a convenience, not a gate.
export const IMPORT_ALLOWLIST: string[] = [
  "ambitiouskitchen.com",
  "kingarthurbaking.com",
  "sallysbakingaddiction.com",
  "recipetineats.com",
  "cookieandkate.com",
  "pinchofyum.com",
  "skinnytaste.com",
  "minimalistbaker.com",
  "thewoksoflife.com",
  "budgetbytes.com",
  "downshiftology.com",
];

export function hostOf(raw: string): string | null {
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isSupportedUrl(
  raw: string,
): { host: string | null; supported: boolean } {
  const host = hostOf(raw);
  return { host, supported: !!host && IMPORT_ALLOWLIST.includes(host) };
}

/** Repair a doubled paste ("https://site/xhttps://site/x" → "https://site/x").
 *  A second http(s):// in the PATH makes new URL() accept it with the right host
 *  but a bogus path (→ the "supported ✓ but HTTP 404" import bug). Keep only the
 *  first copy; a scheme after ?/# (a real ?next=https://… param) is left alone.
 *  Mirrors supabase/functions/import-recipe/parse.ts. */
export function dedupePastedUrl(raw: string): string {
  const trimmed = raw.trim();
  const m = /https?:\/\//i.exec(trimmed.slice(1)); // first scheme after char 0
  if (!m) return trimmed;
  const secondAt = m.index + 1;
  const before = trimmed.slice(0, secondAt);
  if (before.includes("?") || before.includes("#")) return trimmed;
  return before;
}
