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
