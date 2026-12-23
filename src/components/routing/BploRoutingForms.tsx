"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, GitBranch, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Alert } from "@/components/ui/Alert";
import {
  assignDepartmentManualAction,
  bploSetApplicationStatusAction,
  removeAssignmentAction,
} from "@/lib/routing/actions";

export function BploAssignDepartmentForm({
  applicationId,
  activeDepartments,
  departmentMembers,
  suggestedRules,
  assignedDepartmentIds,
}: {
  applicationId: string;
  activeDepartments: { id: string; department_name: string; department_code: string; is_external_agency: boolean }[];
  departmentMembers: {
    department_id: string;
    profile_id: string;
    profiles: { id: string; full_name: string; role: string } | null;
  }[];
  suggestedRules: {
    id: string;
    rule_name: string;
    department_id: string;
    review_sequence: number;
    review_group: string;
    is_required: boolean;
    departments: { department_name: string; department_code: string } | null;
  }[];
  assignedDepartmentIds: string[];
}) {
  const router = useRouter();
  const [selectedDept, setSelectedDept] = useState(activeDepartments[0]?.id ?? "");
  const [assignedTo, setAssignedTo] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high" | "urgent">("normal");
  const [sequence, setSequence] = useState(1);
  const [isRequired, setIsRequired] = useState(true);
  const [targetDate, setTargetDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const membersForDept = departmentMembers.filter((m) => m.department_id === selectedDept && m.profiles);

  function assign(payload: Parameters<typeof assignDepartmentManualAction>[0]) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await assignDepartmentManualAction(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Assigned.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Matched routing rules"
          description="Configured rules matching this application's permit type and business attributes."
        />
        <CardBody>
          {suggestedRules.length === 0 ? (
            <p className="text-sm text-slate-600">
              No configured routing rules match this application. Select the appropriate departments manually below.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {suggestedRules.map((rule) => {
                const alreadyAssigned = assignedDepartmentIds.includes(rule.department_id);
                return (
                  <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {rule.departments?.department_name} ({rule.departments?.department_code})
                      </p>
                      <p className="text-xs text-slate-500">
                        Rule: {rule.rule_name} · Stage {rule.review_sequence} ·{" "}
                        {rule.is_required ? "Mandatory" : "Optional"}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={alreadyAssigned ? "secondary" : "primary"}
                      disabled={pending || alreadyAssigned}
                      onClick={() =>
                        assign({
                          applicationId,
                          departmentId: rule.department_id,
                          routingRuleId: rule.id,
                          reviewSequence: rule.review_sequence,
                          reviewGroup: rule.review_group,
                          isRequired: rule.is_required,
                          priority: "normal",
                        })
                      }
                    >
                      <GitBranch className="h-4 w-4" aria-hidden="true" />
                      {alreadyAssigned ? "Assigned" : "Assign from rule"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Manual department assignment"
          description="Assign any active municipal department or external agency to review this application."
        />
        <CardBody>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedDept) return;
              assign({
                applicationId,
                departmentId: selectedDept,
                assignedTo: assignedTo || undefined,
                reviewSequence: sequence,
                isRequired,
                priority,
                targetDate: targetDate || undefined,
              });
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="assign-dept" className="block text-sm font-medium text-slate-700">
                  Department *
                </label>
                <select
                  id="assign-dept"
                  value={selectedDept}
                  onChange={(e) => {
                    setSelectedDept(e.target.value);
                    setAssignedTo("");
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.department_name} ({d.department_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="assign-reviewer" className="block text-sm font-medium text-slate-700">
                  Specific reviewer (optional)
                </label>
                <select
                  id="assign-reviewer"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Any department reviewer</option>
                  {membersForDept.map((m) => (
                    <option key={m.profile_id} value={m.profile_id}>
                      {m.profiles?.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="assign-priority" className="block text-sm font-medium text-slate-700">
                  Priority
                </label>
                <select
                  id="assign-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as "low" | "normal" | "high" | "urgent")}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label htmlFor="assign-seq" className="block text-sm font-medium text-slate-700">
                  Review sequence
                </label>
                <input
                  id="assign-seq"
                  type="number"
                  min={1}
                  max={50}
                  value={sequence}
                  onChange={(e) => setSequence(Number(e.target.value) || 1)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="assign-target" className="block text-sm font-medium text-slate-700">
                  Internal target date
                </label>
                <input
                  id="assign-target"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={isRequired}
                    onChange={(e) => setIsRequired(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Mandatory clearance
                </label>
              </div>
            </div>

            {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
            {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={pending || !selectedDept}>
                {pending ? "Assigning..." : "Assign department"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

export function RemoveAssignmentButton({
  assignmentId,
  applicationId,
  departmentName,
}: {
  assignmentId: string;
  applicationId: string;
  departmentName: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <ConfirmDialog
      triggerLabel="Remove"
      triggerVariant="ghost"
      triggerSize="sm"
      disabled={pending}
      title="Remove department assignment?"
      description={`Remove ${departmentName} from this application's departmental routing?`}
      confirmLabel="Remove assignment"
      confirmVariant="danger"
      onConfirm={async () => {
        await new Promise<void>((resolve) => {
          startTransition(async () => {
            await removeAssignmentAction(assignmentId, applicationId, `Removed ${departmentName}`);
            router.refresh();
            resolve();
          });
        });
      }}
    >
      <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
      Remove
    </ConfirmDialog>
  );
}

export function BploFinalDecisionForm({
  applicationId,
  currentStatus,
  hasIncompleteRequired,
}: {
  applicationId: string;
  currentStatus: string;
  hasIncompleteRequired: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(hasIncompleteRequired ? "returned_for_correction" : "approved");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isFinalized = ["approved", "rejected", "cancelled"].includes(currentStatus);

  function recordDecision() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await bploSetApplicationStatusAction({
        applicationId,
        status,
        remarks,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Decision recorded.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="BPLO final human assessment"
        description="AI checks and departmental recommendations are advisory. Only authorized BPLO personnel record final decisions."
      />
      <CardBody>
        {isFinalized ? (
          <Alert tone="info">
            This application already has a final status ({currentStatus.replace(/_/g, " ")}).
          </Alert>
        ) : (
          <div className="space-y-4">
            {hasIncompleteRequired ? (
              <Alert tone="warning" title="Mandatory departmental reviews incomplete">
                One or more mandatory departmental reviews are still incomplete. Final approval and For Final BPLO Review
                are blocked until all mandatory departments complete their review.
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="bplo-decision" className="block text-sm font-medium text-slate-700">
                  Decision / Status transition <span className="text-red-600">*</span>
                </label>
                <select
                  id="bplo-decision"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-card focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                >
                  <option value="for_final_bplo_review" disabled={hasIncompleteRequired}>
                    Mark For Final BPLO Review
                  </option>
                  <option value="approved" disabled={hasIncompleteRequired}>
                    Approve Application
                  </option>
                  <option value="returned_for_correction">Return for Correction</option>
                  <option value="pending_applicant_action">Pending Applicant Action</option>
                  <option value="rejected">Reject Application</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="bplo-remarks" className="block text-sm font-medium text-slate-700">
                Official remarks / reason (required for return or rejection)
              </label>
              <textarea
                id="bplo-remarks"
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Record the basis for this BPLO assessment..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-card focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>

            {error ? <Alert tone="error">{error}</Alert> : null}
            {message ? <Alert tone="success">{message}</Alert> : null}

            <div className="flex justify-end">
              <ConfirmDialog
                triggerLabel={pending ? "Recording..." : "Record BPLO decision"}
                triggerVariant="primary"
                triggerSize="md"
                disabled={pending}
                title="Confirm official BPLO decision"
                description={`Are you sure you want to set this application's status to "${status.replace(/_/g, " ")}"? This action is recorded in the official status history and audit log.`}
                confirmLabel="Confirm decision"
                confirmVariant={status === "rejected" ? "danger" : "primary"}
                onConfirm={recordDecision}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {pending ? "Recording..." : "Record BPLO decision"}
              </ConfirmDialog>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
