import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { importRecipe } from "../lib/functions";
import {
  dedupePastedUrl,
  IMPORT_ALLOWLIST,
  isSupportedUrl,
} from "../lib/allowlist";

export function ImportRecipePage() {
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Repair a doubled paste before checking/importing (the original 404 bug).
  const cleanUrl = useMemo(() => dedupePastedUrl(url), [url]);
  const wasRepaired = url.trim().length > 0 && cleanUrl !== url.trim();
  const check = useMemo(() => isSupportedUrl(cleanUrl), [cleanUrl]);

  async function submit() {
    setError(null);
    if (!check.supported) {
      return setError("Paste a link from one of the supported sites below.");
    }
    setBusy(true);
    const { data, error } = await importRecipe(cleanUrl);
    if (error) {
      setError(error.messages.join(" ") || "Couldn't import that recipe.");
      setBusy(false);
      return;
    }
    // Hand the draft to the recipe form in review mode.
    navigate("/recipes/new", {
      state: { draft: data!.draft, warnings: data!.warnings },
    });
  }

  return (
    <div className="page">
      <BackLink to="/recipes">Recipes</BackLink>
      <div className="page-head">
        <h1>Import recipe</h1>
      </div>

      <section className="panel">
        <label>
          Recipe URL
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            autoFocus
          />
        </label>
        {url.trim() &&
          (check.supported
            ? <div className="notice">✓ {check.host} is supported</div>
            : (
              <div className="error">
                {check.host ?? "That"} isn&apos;t a supported site — see the
                options below.
              </div>
            ))}
        {wasRepaired && (
          <p className="muted small">
            Fixed a duplicated link — importing{" "}
            <code>{cleanUrl}</code>
          </p>
        )}
        <p className="muted small">
          Paste a link from a supported site. We&apos;ll read it and fill in the
          form for you to review, match ingredients, tag meal slots, and save.
        </p>
        {error && <div className="error">{error}</div>}
        <button
          className="btn"
          onClick={submit}
          disabled={busy || !check.supported}
        >
          {busy ? "Reading…" : "Import"}
        </button>
      </section>

      <section className="panel">
        <h2>Supported sites</h2>
        <p className="muted small">
          URL import works only with the sites below (they publish structured
          recipe data we can read reliably). Popular sites like NYT Cooking,
          AllRecipes, Serious Eats, Food Network, and Bon Appétit{" "}
          <strong>aren&apos;t supported here</strong> — for a NYT Cooking recipe,{" "}
          <Link to="/recipes/import-pdf">import its PDF</Link> instead; for
          anything else, <Link to="/recipes/new">add it manually</Link>.
        </p>
        <div className="chips">
          {IMPORT_ALLOWLIST.map((h) => (
            <span key={h} className="chip-static">{h}</span>
          ))}
        </div>
      </section>
    </div>
  );
}
