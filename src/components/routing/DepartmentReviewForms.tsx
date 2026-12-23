"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Play, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  reassignReviewerAction,
  returnDepartmentReviewAction,
  startDepartmentReviewAction,
  submitDepartmentReviewAction,
} from "@/lib/routing/actions";
import { REVIEW_OUTCOMES } from "@/lib/routing/constants";

export function DepartmentReviewForm({
  assignmentId,
  applicationId,
  assignmentStatus,
}: {
  assignmentId: string;
  applicationId: string;
  assignmentStatus: string;
}) {
  const router = useRouter();
  const [outcome, setOutcome] = useState("recommended_for_clearance");
  const [findings, setFindings] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function startReview() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await startDepartmentReviewAction(assignmentId, applicationId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Review started.");
      router.refresh();
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await submitDepartmentReviewAction({
        assignmentId,
        applicationId,
        outcome,
        findings,
        recommendations,
        internalRemarks,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Review submitted.");
      setFindings("");
      setRecommendations("");
      setInternalRemarks("");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Record departmental review"
        description="Departmental findings and recommendations are advisory to the BPLO. Departments do not issue permits."
        action={
          assignmentStatus === "pending" ? (
            <Button size="sm" variant="secondary" disabled={pending} onClick={startReview}>
              <Play className="h-4 w-4" aria-hidden="true" />
              Start review
            </Button>
          ) : undefined
        }
      />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="dept-outcome" className="block text-sm font-medium text-slate-700">
              Review outcome *
            </label>
            <select
              id="dept-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            >
              {REVIEW_OUTCOMES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label} — {o.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dept-findings" className="block text-sm font-medium text-slate-700">
              Findings *
            </label>
            <textarea
              id="dept-findings"
              required
              minLength={3}
              maxLength={4000}
              rows={4}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              placeholder="Document technical, safety, or compliance observations..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="dept-recs" className="block text-sm font-medium text-slate-700">
              Recommendations for BPLO / applicant
            </label>
            <textarea
              id="dept-recs"
              maxLength={2000}
              rows={3}
              value={recommendations}
              onChange={(e) => setRecommendations(e.target.value)}
              placeholder="Suggested conditions, corrections, or clearance recommendation..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="dept-internal" className="block text-sm font-medium text-slate-700">
              Internal remarks (staff only — never visible to applicants)
            </label>
            <textarea
              id="dept-internal"
              maxLength={2000}
              rows={2}
              value={internalRemarks}
              onChange={(e) => setInternalRemarks(e.target.value)}
              placeholder="Confidential internal notes for BPLO and department staff..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
          {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {pending ? "Submitting..." : "Submit departmental review"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function HeadReviewerActions({
  assignmentId,
  applicationId,
  currentAssigneeId,
  members,
}: {
  assignmentId: string;
  applicationId: string;
  currentAssigneeId: string | null;
  members: { profile_id: string; full_name: string }[];
}) {
  const router = useRouter();
  const [assignee, setAssignee] = useState(currentAssigneeId ?? "");
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Assign reviewer"
        value={assignee}
        onChange={(e) => {
          const val = e.target.value;
          setAssignee(val);
          startTransition(async () => {
            await reassignReviewerAction(assignmentId, val || null, applicationId);
            router.refresh();
          });
        }}
        disabled={pending}
        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
      >
        <option value="">Unassigned</option>
        {members.map((m) => (
          <option key={m.profile_id} value={m.profile_id}>
            {m.full_name}
          </option>
        ))}
      </select>

      <ConfirmDialog
        triggerLabel="Return"
        triggerVariant="ghost"
        triggerSize="sm"
        disabled={pending}
        title="Return departmental review"
        description="Return this review to the assigned reviewer so findings can be updated."
        confirmLabel="Return review"
        confirmVariant="primary"
        requireReason
        reasonLabel="Reason for returning"
        reasonPlaceholder="Specify what needs to be clarified or updated..."
        onConfirm={async (reason) => {
          if (!reason) return;
          await new Promise<void>((resolve) => {
            startTransition(async () => {
              await returnDepartmentReviewAction(assignmentId, reason, applicationId);
              router.refresh();
              resolve();
            });
          });
        }}
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Return
      </ConfirmDialog>
    </div>
  );
}
