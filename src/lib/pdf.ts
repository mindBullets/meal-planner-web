import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** A positioned text run from the PDF. x/y are PDF points (y increases upward);
 *  w is the run width — kept so callers can split columns by x and rebuild lines
 *  by y (NYT recipes are a two-column layout that a flat text dump destroys). */
export interface PdfItem {
  x: number;
  y: number;
  w: number;
  page: number;
  text: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ");
}

/** Extract the PDF's text runs with positions (browser-side, no upload). */
export async function extractPdfItems(file: File): Promise<PdfItem[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const items: PdfItem[] = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    for (const it of content.items) {
      if (!("str" in it)) continue;
      const t = it as TextItem;
      if (t.str.trim() === "") continue;
      items.push({
        x: t.transform[4],
        y: t.transform[5],
        w: t.width,
        page,
        text: decodeEntities(t.str),
      });
    }
  }
  return items;
}
