import { z } from "zod";

export const departmentUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Department name must be at least 2 characters.").max(160),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,16}$/, "Code must be 2–16 uppercase letters, numbers, _ or -."),
  description: z.string().trim().max(500).optional().default(""),
  contactInfo: z.string().trim().max(300).optional().default(""),
  isExternalAgency: z.boolean().default(false),
});

export const routingRuleUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  ruleName: z.string().trim().min(3, "Rule name must be at least 3 characters.").max(160),
  description: z.string().trim().max(1000).optional().default(""),
  permitTypeId: z.string().uuid("Select a valid permit type."),
  businessCategory: z.string().trim().max(120).optional().default(""),
  departmentId: z.string().uuid("Select a valid department."),
  minEmployees: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().min(0).max(100000).optional(),
  ),
  ownershipTypes: z.array(z.string()).optional().default([]),
  isRequired: z.boolean().default(true),
  reviewSequence: z.coerce.number().int().min(1).max(50).default(1),
  reviewGroup: z.string().trim().min(1).max(60).default("default"),
  isActive: z.boolean().default(true),
});

export const assignDepartmentSchema = z.object({
  applicationId: z.string().uuid(),
  departmentId: z.string().uuid("Select a department."),
  assignedTo: z.string().uuid().optional(),
  routingRuleId: z.string().uuid().optional(),
  reviewSequence: z.coerce.number().int().min(1).max(50).default(1),
  reviewGroup: z.string().trim().min(1).max(60).default("default"),
  isRequired: z.boolean().default(true),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Target date must be YYYY-MM-DD.")
    .optional()
    .or(z.literal("")),
});

export const submitReviewSchema = z
  .object({
    assignmentId: z.string().uuid(),
    outcome: z.enum([
      "recommended_for_clearance",
      "needs_clarification",
      "requires_correction",
      "not_recommended",
      "completed",
    ]),
    findings: z.string().trim().min(3, "Findings are required.").max(4000),
    recommendations: z.string().trim().max(2000).optional().default(""),
    internalRemarks: z.string().trim().max(2000).optional().default(""),
  })
  .superRefine((val, ctx) => {
    if (
      ["needs_clarification", "requires_correction", "not_recommended"].includes(val.outcome) &&
      val.findings.trim().length < 10
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["findings"],
        message: "Provide meaningful findings (at least 10 characters) for this outcome.",
      });
    }
  });

export const bploDecisionSchema = z
  .object({
    applicationId: z.string().uuid(),
    status: z.enum([
      "initial_bplo_review",
      "for_departmental_review",
      "pending_applicant_action",
      "for_final_bplo_review",
      "returned_for_correction",
      "approved",
      "rejected",
    ]),
    remarks: z.string().trim().max(2000).optional().default(""),
  })
  .superRefine((val, ctx) => {
    if (["returned_for_correction", "rejected"].includes(val.status) && val.remarks.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["remarks"],
        message: "Provide a clear reason or remarks (at least 5 characters).",
      });
    }
  });
