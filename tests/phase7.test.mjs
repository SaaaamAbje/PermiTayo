import { evaluateRoutingRules } from "../src/lib/routing/evaluator.ts";
import {
  bploDecisionSchema,
  departmentUpsertSchema,
  routingRuleUpsertSchema,
  submitReviewSchema,
} from "../src/lib/routing/schemas.ts";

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

const PT_NEW = "11111111-1111-4111-8111-111111111110";
const PT_REN = "11111111-1111-4111-8111-111111111111";
const DEPT_MEO = "11111111-1111-4111-8111-111111111120";
const DEPT_BFP = "11111111-1111-4111-8111-111111111121";

await test("routing evaluator: matches permit type, category, conditions, and sorts by sequence", () => {
  const rules = [
    {
      id: "r2",
      rule_name: "BFP Stage 2",
      description: null,
      permit_type_id: PT_NEW,
      business_category: null,
      department_id: DEPT_BFP,
      conditions: { min_employees: 5 },
      is_required: true,
      review_sequence: 2,
      review_group: "default",
      is_active: true,
    },
    {
      id: "r1",
      rule_name: "MEO Stage 1",
      description: null,
      permit_type_id: PT_NEW,
      business_category: "Manufacturing",
      department_id: DEPT_MEO,
      conditions: {},
      is_required: true,
      review_sequence: 1,
      review_group: "default",
      is_active: true,
    },
    {
      id: "r3",
      rule_name: "Inactive Rule",
      description: null,
      permit_type_id: PT_NEW,
      business_category: null,
      department_id: DEPT_BFP,
      conditions: {},
      is_required: true,
      review_sequence: 1,
      review_group: "default",
      is_active: false,
    },
  ];

  const matched = evaluateRoutingRules(rules, {
    permitTypeId: PT_NEW,
    businessCategory: "Manufacturing",
    ownershipType: "sole_proprietorship",
    employeeCount: 10,
  });
  assert(matched.length === 2, `expected 2 matched rules, got ${matched.length}`);
  assert(matched[0].id === "r1" && matched[1].id === "r2", "must sort by review_sequence ascending");

  const smallMatched = evaluateRoutingRules(rules, {
    permitTypeId: PT_NEW,
    businessCategory: "Retail",
    ownershipType: "sole_proprietorship",
    employeeCount: 2,
  });
  assert(smallMatched.length === 0, "must return empty when no rules match (never invent rules)");

  const wrongType = evaluateRoutingRules(rules, {
    permitTypeId: PT_REN,
    businessCategory: "Manufacturing",
    ownershipType: "sole_proprietorship",
    employeeCount: 10,
  });
  assert(wrongType.length === 0, "must not match different permit type");
});

await test("schemas: validates department, routing rule, review findings, and BPLO decision remarks", () => {
  const deptOk = departmentUpsertSchema.safeParse({
    name: "Bureau of Fire Protection",
    code: "bfp_ext",
    isExternalAgency: true,
  });
  assert(deptOk.success && deptOk.data.code === "BFP_EXT", "department code should uppercase");

  const ruleOk = routingRuleUpsertSchema.safeParse({
    ruleName: "Engineering Review",
    permitTypeId: PT_NEW,
    departmentId: DEPT_MEO,
    reviewSequence: 1,
  });
  assert(ruleOk.success, "valid routing rule should pass");

  const shortClarify = submitReviewSchema.safeParse({
    assignmentId: PT_NEW,
    outcome: "needs_clarification",
    findings: "Too short",
  });
  assert(!shortClarify.success, "needs_clarification requires meaningful findings >= 10 chars");

  const validClarify = submitReviewSchema.safeParse({
    assignmentId: PT_NEW,
    outcome: "needs_clarification",
    findings: "Floor plan dimensions are missing on page 2.",
  });
  assert(validClarify.success, "detailed findings should pass");

  const rejectNoReason = bploDecisionSchema.safeParse({
    applicationId: PT_NEW,
    status: "rejected",
    remarks: "No",
  });
  assert(!rejectNoReason.success, "rejection requires reason >= 5 chars");
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Phase 7 unit tests passed.`);
if (failed.length > 0) process.exit(1);
