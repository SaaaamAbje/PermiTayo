export interface RoutingRuleCandidate {
  id: string;
  rule_name: string;
  description: string | null;
  permit_type_id: string;
  business_category: string | null;
  department_id: string;
  conditions: Record<string, unknown>;
  is_required: boolean;
  review_sequence: number;
  review_group: string;
  is_active: boolean;
}

export interface ApplicationRoutingContext {
  permitTypeId: string;
  businessCategory: string | null;
  ownershipType: string | null;
  employeeCount: number | null;
}

/**
 * Evaluates active routing rules against an application's attributes.
 * Never invents rules: only returns rules whose configured conditions match.
 */
export function evaluateRoutingRules<T extends RoutingRuleCandidate>(
  rules: T[],
  context: ApplicationRoutingContext,
): T[] {
  const matched = rules.filter((rule) => {
    if (!rule.is_active) return false;
    if (rule.permit_type_id !== context.permitTypeId) return false;

    if (rule.business_category && rule.business_category.trim()) {
      const ruleCat = rule.business_category.trim().toLowerCase();
      const appCat = (context.businessCategory ?? "").trim().toLowerCase();
      if (ruleCat !== appCat) return false;
    }

    const cond = rule.conditions ?? {};
    if (typeof cond.min_employees === "number" && cond.min_employees > 0) {
      if ((context.employeeCount ?? 0) < cond.min_employees) return false;
    }

    if (Array.isArray(cond.ownership_types) && cond.ownership_types.length > 0) {
      const allowed = cond.ownership_types.map((o) => String(o).toLowerCase());
      if (!context.ownershipType || !allowed.includes(context.ownershipType.toLowerCase())) {
        return false;
      }
    }

    return true;
  });

  return matched.sort((a, b) => a.review_sequence - b.review_sequence);
}
