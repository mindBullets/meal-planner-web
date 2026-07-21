import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { extractPdfItems } from "../lib/pdf";
import { parseNytPdf } from "../lib/recipeText";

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
      navigate("/recipes/new", {
        state: {
          draft,
          warnings: [
            "Imported from a PDF — check the ingredients and amounts, and tag meal slots before saving.",
          ],
        },
      });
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
          Export a recipe as a PDF (e.g. from NYT Cooking) and drop it here. We
          read it and fill in the form for you to review, match ingredients, and
          tag meal slots. Most PDFs don&apos;t include nutrition — use
          &quot;Verify with USDA&quot; on the saved recipe to compute macros.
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
