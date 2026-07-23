import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { extractPdfItems } from "../lib/pdf";
import { looksLikeNytPdf, parseNytPdf } from "../lib/recipeText";

export function ImportPdfPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const items = await extractPdfItems(file);
      if (items.length === 0) {
        throw new Error(
          "Couldn't read any text from that PDF (is it a scanned image?).",
        );
      }
      const draft = parseNytPdf(items);
      const warnings = [
        "Imported from a PDF — check the ingredients and amounts, and tag meal slots before saving.",
      ];
      // The parser is tuned for NYT Cooking's exact two-column layout. On any
      // other PDF it produces a confident-but-likely-wrong draft; surface that
      // instead of failing silently.
      if (!looksLikeNytPdf(items) || draft.ingredients.length === 0) {
        warnings.unshift(
          "This didn't look like a NYT Cooking PDF. The importer only understands NYT Cooking's layout, so the fields below may be wrong or incomplete — review every one carefully, or go back and add the recipe manually.",
        );
      }
      navigate("/recipes/new", { state: { draft, warnings } });
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <BackLink to="/recipes">Recipes</BackLink>
      <div className="page-head">
        <h1>Import from PDF</h1>
      </div>
      <section className="panel">
        <p className="muted small">
          Built for <strong>NYT Cooking</strong> PDF exports — drop one here and
          we read its two-column layout and fill in the form for you to review.
          Other PDF layouts often won&apos;t parse correctly; we&apos;ll flag it
          if a PDF doesn&apos;t look like NYT Cooking. PDFs carry no nutrition —
          use &quot;Verify with USDA&quot; on the saved recipe to compute macros.
        </p>
        <label className={"filedrop" + (busy ? " busy" : "")}>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => handleFile(e.target.files?.[0])}
            disabled={busy}
          />
          <span>
            {busy ? `Reading ${fileName ?? "PDF"}…` : "Choose a PDF file"}
          </span>
        </label>
        {error && <div className="error">{error}</div>}
      </section>
    </div>
  );
}
