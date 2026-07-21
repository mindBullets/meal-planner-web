// ============================================================================
// source.ts — a recipe's "source" from its (free-text) source_url column.
//
// The backend has no dedicated source column, so source_url holds EITHER a real
// URL (web imports) OR a plain label ("NYT Cooking", "PDF") for imports with no
// canonical URL. This helper normalizes both into one shape so the list filter,
// the list rows, and the detail page all agree on key + label + linkability.
// ============================================================================

const KNOWN_HOSTS: Record<string, string> = {
  "nytimes.com": "NYT Cooking",
  "cooking.nytimes.com": "NYT Cooking",
  "downshiftology.com": "Downshiftology",
  "recipetineats.com": "RecipeTin Eats",
  "ambitiouskitchen.com": "Ambitious Kitchen",
  "sallysbakingaddiction.com": "Sally's Baking",
  "cookieandkate.com": "Cookie + Kate",
  "pinchofyum.com": "Pinch of Yum",
  "skinnytaste.com": "Skinnytaste",
  "minimalistbaker.com": "Minimalist Baker",
  "thewoksoflife.com": "Woks of Life",
  "budgetbytes.com": "Budget Bytes",
  "kingarthurbaking.com": "King Arthur",
};

export interface SourceInfo {
  key: string; // stable bucket key for filtering
  label: string; // human label
  url: string | null; // set only when it's a real link
}

/** Normalize a recipe's source_url into a filterable/displayable source.
 *  Returns null when there is no source at all. */
export function sourceInfo(sourceUrl: string | null | undefined): SourceInfo | null {
  const s = sourceUrl?.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const host = new URL(s).hostname.replace(/^www\./, "");
      return { key: host, label: KNOWN_HOSTS[host] ?? host, url: s };
    } catch {
      // malformed URL — fall through and treat the whole string as a label
    }
  }
  return { key: s.toLowerCase(), label: s, url: null };
}
