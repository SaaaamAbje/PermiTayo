import { computeApplicationStages, isSafeNotificationUrl } from "../src/lib/notifications/constants.ts";
import { notificationFilterSchema, notificationPreferencesSchema } from "../src/lib/notifications/schemas.ts";

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion failed");
}

await test("progress stages: reflect actual workflow states without arbitrary percentages", () => {
  const submitted = computeApplicationStages("submitted");
  assert(submitted[0].state === "completed" && submitted[1].state === "current", "submitted should have intake current");

  const deptActive = computeApplicationStages("department_review_in_progress");
  assert(
    deptActive[0].state === "completed" &&
      deptActive[1].state === "completed" &&
      deptActive[2].state === "current",
    "department_review_in_progress should show dept stage current",
  );

  const returned = computeApplicationStages("returned_for_correction");
  assert(returned[1].state === "attention", "returned_for_correction should highlight attention");

  const approved = computeApplicationStages("approved");
  assert(approved.every((s) => s.state === "completed") && approved[4].label === "Approved", "approved should complete all stages");
});

await test("action URL validator: allows only internal /dashboard/ paths", () => {
  assert(isSafeNotificationUrl("/dashboard/applicant/tracking/123"), "internal dashboard path should pass");
  assert(!isSafeNotificationUrl("https://evil.example.com"), "external URL must be rejected");
  assert(!isSafeNotificationUrl("//evil.example.com"), "protocol-relative URL must be rejected");
  assert(!isSafeNotificationUrl("/login"), "non-dashboard path must be rejected");
  assert(!isSafeNotificationUrl(null), "null must be rejected");
});

await test("schemas: validates notification preferences and filter values", () => {
  const prefs = notificationPreferencesSchema.safeParse({
    applicationStatusUpdates: true,
    documentVerificationUpdates: false,
    reviewAssignments: true,
    correctionRequests: true,
    deadlineReminders: false,
  });
  assert(prefs.success, "valid preferences should pass");

  assert(notificationFilterSchema.safeParse("action_required").success, "valid filter should pass");
  assert(!notificationFilterSchema.safeParse("invalid_filter").success, "invalid filter should be rejected");
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Phase 8 unit tests passed.`);
if (failed.length > 0) process.exit(1);
