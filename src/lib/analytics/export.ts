import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ReportPayload } from "./calculator";

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function reportToCsv(report: ReportPayload): string {
  const lines: string[] = [
    [report.title].map(escapeCsvCell).join(","),
    [report.municipality].map(escapeCsvCell).join(","),
    ["Reporting Period", report.reportingPeriod].map(escapeCsvCell).join(","),
    ["Applied Filters", report.appliedFilters.join("; ")].map(escapeCsvCell).join(","),
    ["Date Generated", report.generatedAt].map(escapeCsvCell).join(","),
    "",
    report.columns.map(escapeCsvCell).join(","),
    ...report.rows.map((row) => row.map(escapeCsvCell).join(",")),
    "",
    ["Summary Totals", ""].map(escapeCsvCell).join(","),
    ...Object.entries(report.totals).map(([k, v]) => [k, v].map(escapeCsvCell).join(",")),
  ];

  return lines.join("\r\n");
}

export async function reportToPdfBytes(report: ReportPayload): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([612, 792]);
  let y = 745;

  const writeLine = (text: string, size = 10, isBold = false, color = rgb(0.1, 0.15, 0.25)) => {
    if (y < 55) {
      page = doc.addPage([612, 792]);
      y = 745;
    }
    const clean = text.replace(/[^\x20-\x7E]/g, " ");
    page.drawText(clean.slice(0, 95), {
      x: 42,
      y,
      size,
      font: isBold ? bold : font,
      color,
    });
    y -= size + 6;
  };

  writeLine(report.municipality.toUpperCase(), 11, true, rgb(0.08, 0.25, 0.45));
  writeLine(report.title, 15, true);
  writeLine(`Reporting Period: ${report.reportingPeriod}`, 9);
  writeLine(`Applied Filters: ${report.appliedFilters.join("; ")}`, 9);
  writeLine(`Generated: ${report.generatedAt}`, 9);
  y -= 8;

  writeLine(report.columns.join("  |  "), 9, true);
  writeLine("-".repeat(90), 8);

  if (report.rows.length === 0) {
    writeLine("No records match the selected filters.", 10);
  } else {
    for (const row of report.rows) {
      writeLine(row.map((c) => String(c)).join("  |  "), 9);
    }
  }

  y -= 10;
  writeLine("SUMMARY TOTALS", 10, true);
  for (const [k, v] of Object.entries(report.totals)) {
    writeLine(`${k}: ${v}`, 9);
  }

  return doc.save();
}
