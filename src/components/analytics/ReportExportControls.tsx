"use client";

import { useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { buildReportPayload, type AnalyticsAppRow, type ChartSeries, type DepartmentPerformanceRow, type ProcessingPerformance, type SummaryMetrics } from "@/lib/analytics/calculator";
import { reportToCsv, reportToPdfBytes } from "@/lib/analytics/export";
import { REPORT_TYPES, type AnalyticsFilter, type ReportType } from "@/lib/analytics/schemas";

export function ReportExportControls({
  apps,
  summary,
  charts,
  deptPerf,
  processing,
  filters,
}: {
  apps: AnalyticsAppRow[];
  summary: SummaryMetrics;
  charts: ChartSeries;
  deptPerf: DepartmentPerformanceRow[];
  processing: ProcessingPerformance;
  filters: AnalyticsFilter;
}) {
  const [selectedType, setSelectedType] = useState<ReportType>("application_summary");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewReport = buildReportPayload({
    reportType: selectedType,
    apps,
    summary,
    charts,
    deptPerf,
    processing,
    filters,
  });

  function downloadCsv() {
    setError(null);
    try {
      const csv = reportToCsv(previewReport);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `permitayo-${selectedType}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Could not generate CSV export.");
    }
  }

  async function downloadPdf() {
    setError(null);
    setBusy(true);
    try {
      const bytes = await reportToPdfBytes(previewReport);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `permitayo-${selectedType}-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Could not generate PDF export.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Report generation & export"
        description="Generate official municipal reports from the currently filtered records."
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button size="sm" variant="secondary" onClick={downloadCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={downloadPdf}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              {busy ? "Generating PDF..." : "Export PDF"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        <div className="max-w-sm print:hidden">
          <label htmlFor="report-type" className="block text-sm font-medium text-slate-700">
            Select report
          </label>
          <select
            id="report-type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as ReportType)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            {REPORT_TYPES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                {previewReport.municipality}
              </p>
              <h3 className="text-base font-semibold text-slate-900">{previewReport.title}</h3>
              <p className="text-xs text-slate-500">
                Period: {previewReport.reportingPeriod} · Filters: {previewReport.appliedFilters.join("; ")}
              </p>
            </div>
            <p className="text-xs text-slate-500">Generated: {previewReport.generatedAt.slice(0, 10)}</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  {previewReport.columns.map((c) => (
                    <th key={c} className="px-3 py-2 font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {previewReport.rows.length === 0 ? (
                  <tr>
                    <td colSpan={previewReport.columns.length} className="px-3 py-6 text-center text-slate-500">
                      No records match the selected filters.
                    </td>
                  </tr>
                ) : (
                  previewReport.rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-slate-800">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-200 pt-3 text-xs text-slate-700">
            {Object.entries(previewReport.totals).map(([k, v]) => (
              <span key={k}>
                <strong>{k}:</strong> {v}
              </span>
            ))}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
