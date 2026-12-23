import { z } from "zod";
import { APPLICATION_STATUSES } from "@/lib/applications/constants";

export const REPORT_TYPES = [
  { value: "application_summary", label: "Application Summary Report" },
  { value: "permit_type", label: "Permit Type Report" },
  { value: "application_status", label: "Application Status Report" },
  { value: "departmental_performance", label: "Departmental Performance Report" },
  { value: "processing_time", label: "Application Processing Time Report" },
  { value: "approved_rejected", label: "Approved and Rejected Applications Report" },
] as const;

export type ReportType = (typeof REPORT_TYPES)[number]["value"];

export const analyticsFilterSchema = z.object({
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  permitTypeId: z.string().uuid().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  departmentId: z.string().uuid().optional(),
  year: z.coerce.number().int().min(2020).max(2099).optional(),
});

export type AnalyticsFilter = z.infer<typeof analyticsFilterSchema>;
