// lib/export/export-table.ts
//
// Client-side table export — CSV / Excel / PDF — for list screens whose data is
// already in hand. Every format renders the SAME column set from the SAME row
// array, so what the user downloads is exactly what the table showed them,
// filters included: the caller passes the rows after its own tab/date/search
// pass, never the raw query result.
//
// jsPDF and SheetJS are loaded on demand. Both are heavy and only needed the
// moment someone actually clicks a format, so they must not land in the first
// bundle of a page that merely has a download button on it.

import { logger } from "@/logger/logger";

export type ExportFormat = "csv" | "xlsx" | "pdf";

export const EXPORT_FORMATS: readonly ExportFormat[] = ["pdf", "xlsx", "csv"] as const;

export type ExportCell = string | number | null | undefined;

export type ExportColumn<Row> = {
  header: string;
  value: (row: Row) => ExportCell;
};

export type ExportTableOptions<Row> = {
  /** Base file name, no extension. Gets `.csv` / `.xlsx` / `.pdf` appended. */
  fileName: string;
  /** Printed above the table in the PDF; ignored by CSV/XLSX. */
  title?: string;
  /** Printed under the title in the PDF (e.g. the active filters / date range). */
  subtitle?: string;
  columns: ExportColumn<Row>[];
  rows: Row[];
};

const EXTENSION: Record<ExportFormat, string> = { csv: "csv", xlsx: "xlsx", pdf: "pdf" };

function cellText(cell: ExportCell): string {
  if (cell === null || cell === undefined) return "";
  return String(cell);
}

function toMatrix<Row>(
  columns: ExportColumn<Row>[],
  rows: Row[]
): {
  head: string[];
  body: string[][];
} {
  return {
    head: columns.map((c) => c.header),
    body: rows.map((row) => columns.map((c) => cellText(c.value(row)))),
  };
}

/** Anchor-click download of an in-memory Blob; revokes the URL afterwards. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Deferred so the click has consumed the URL before it goes away.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** RFC 4180 quoting: wrap when the value carries a comma, quote or line break. */
function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function exportCsv<Row>(opts: ExportTableOptions<Row>): void {
  const { head, body } = toMatrix(opts.columns, opts.rows);
  const lines = [head, ...body].map((r) => r.map(csvField).join(","));
  // The BOM is what makes Excel open a UTF-8 CSV with Urdu/Arabic text intact
  // instead of mojibake; without it Excel assumes the system code page.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  saveBlob(blob, `${opts.fileName}.${EXTENSION.csv}`);
}

async function exportXlsx<Row>(opts: ExportTableOptions<Row>): Promise<void> {
  const XLSX = await import("xlsx");
  const { head, body } = toMatrix(opts.columns, opts.rows);
  const sheet = XLSX.utils.aoa_to_sheet([head, ...body]);
  // Column widths from content so the sheet is readable without a manual resize.
  sheet["!cols"] = head.map((h, i) => ({
    wch: Math.min(60, Math.max(h.length, ...body.map((r) => r[i]?.length ?? 0)) + 2),
  }));
  const book = XLSX.utils.book_new();
  // Sheet names are capped at 31 chars by the format itself.
  XLSX.utils.book_append_sheet(book, sheet, (opts.title ?? "Sheet1").slice(0, 31));
  XLSX.writeFile(book, `${opts.fileName}.${EXTENSION.xlsx}`);
}

async function exportPdf<Row>(opts: ExportTableOptions<Row>): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const { head, body } = toMatrix(opts.columns, opts.rows);
  // Landscape: these lists run to 9–10 columns and portrait A4 truncates them.
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  let startY = 40;
  if (opts.title) {
    doc.setFontSize(14);
    doc.text(opts.title, 40, startY);
    startY += 18;
  }
  if (opts.subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(110);
    doc.text(opts.subtitle, 40, startY);
    doc.setTextColor(0);
    startY += 16;
  }
  autoTable(doc, {
    head: [head],
    body,
    startY,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [40, 40, 40] },
    margin: { left: 40, right: 40 },
  });
  doc.save(`${opts.fileName}.${EXTENSION.pdf}`);
}

/**
 * Download `rows` as the chosen format. Resolves when the browser has been
 * handed the file; rejects (after logging) if a lazy chunk fails to load so
 * the caller can toast.
 */
export async function exportTable<Row>(
  format: ExportFormat,
  opts: ExportTableOptions<Row>
): Promise<void> {
  try {
    if (format === "csv") exportCsv(opts);
    else if (format === "xlsx") await exportXlsx(opts);
    else await exportPdf(opts);
  } catch (err) {
    logger.error({ err, format }, "table export failed");
    throw err;
  }
}
