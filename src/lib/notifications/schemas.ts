import { z } from "zod";

export const notificationPreferencesSchema = z.object({
  applicationStatusUpdates: z.boolean(),
  documentVerificationUpdates: z.boolean(),
  reviewAssignments: z.boolean(),
  correctionRequests: z.boolean(),
  deadlineReminders: z.boolean(),
});

export const notificationFilterSchema = z.enum([
  "all",
  "unread",
  "read",
  "application_updates",
  "review_assignments",
  "action_required",
]);
