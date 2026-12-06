import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

// ---------------------------------------------------------------------------
// PDFs simples generados en el servidor (pdf-lib, sin navegador): la
// constancia fiscal anual del inversor y el reporte de pagos de una emisión.
// Las fuentes estándar de PDF (WinAnsi) traen tildes y eñes, pero no todos
// los símbolos: el texto pasa antes por `pdfSafe`.
// ---------------------------------------------------------------------------

const GREEN = rgb(0.07, 0.24, 0.18);
const MUTED = rgb(0.42, 0.44, 0.4);

export function pdfSafe(text: string): string {
  return text.replace(/[  ]/g, " ").replace(/[−–—]/g, "-").replace(/[^\x20-\x7e¡-ÿ]/g, "");
}

export interface PdfTable {
  title: string;
  subtitle: string;
  intro: string[];
  columns: { label: string; width: number; align?: "right" }[];
  rows: string[][];
  totals?: string[];
  footer: string;
}

export async function tablePdf(t: PdfTable): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]);
  let y = 790;
  const left = 56;

  page.drawText("LENGA · RENTA FIJA".replace("·", "-"), { x: left, y, size: 9, font: sans, color: rgb(0.54, 0.45, 0.27) });
  y -= 30;
  page.drawText(pdfSafe(t.title), { x: left, y, size: 20, font: serif, color: GREEN });
  y -= 18;
  page.drawText(pdfSafe(t.subtitle), { x: left, y, size: 10, font: sans, color: MUTED });
  y -= 26;
  for (const line of t.intro) {
    page.drawText(pdfSafe(line), { x: left, y, size: 10, font: sans });
    y -= 15;
  }
  y -= 10;

  const drawRow = (cells: string[], font = sans) => {
    let x = left;
    t.columns.forEach((c, i) => {
      const value = pdfSafe(cells[i] ?? "");
      const w = font.widthOfTextAtSize(value, 9);
      page.drawText(value, { x: c.align === "right" ? x + c.width - w - 4 : x, y, size: 9, font });
      x += c.width;
    });
    y -= 16;
  };
  const header = () => {
    drawRow(t.columns.map((c) => c.label), bold);
    page.drawLine({ start: { x: left, y: y + 11 }, end: { x: 539, y: y + 11 }, thickness: 0.5, color: MUTED });
  };
  header();
  for (const row of t.rows) {
    if (y < 80) {
      page = pdf.addPage([595, 842]);
      y = 790;
      header();
    }
    drawRow(row);
  }
  if (t.totals) {
    page.drawLine({ start: { x: left, y: y + 11 }, end: { x: 539, y: y + 11 }, thickness: 0.5, color: MUTED });
    drawRow(t.totals, bold);
  }
  page.drawText(pdfSafe(t.footer), { x: left, y: 50, size: 8, font: sans, color: MUTED });
  return Buffer.from(await pdf.save());
}
