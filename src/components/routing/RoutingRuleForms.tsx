"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { upsertDepartmentAction, upsertRoutingRuleAction } from "@/lib/routing/actions";

export function CreateDepartmentForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const formData = new FormData(e.currentTarget);
    const formEl = e.currentTarget;

    startTransition(async () => {
      const res = await upsertDepartmentAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Department saved.");
      formEl.reset();
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Add office or external agency"
        description="Create a municipal department or external reviewing agency (such as BFP). Only active offices can receive staff and routing assignments."
        action={
          <Button size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {open ? "Close" : "New office"}
          </Button>
        }
      />
      {message ? (
        <CardBody className="border-b border-slate-100 bg-emerald-50 text-sm text-emerald-900">{message}</CardBody>
      ) : null}
      {open ? (
        <CardBody>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="dept-name" className="block text-sm font-medium text-slate-700">
                  Office / Agency Name *
                </label>
                <input
                  id="dept-name"
                  name="name"
                  required
                  minLength={2}
                  maxLength={160}
                  placeholder="e.g., Municipal Engineering Office"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="dept-code" className="block text-sm font-medium text-slate-700">
                  Code *
                </label>
                <input
                  id="dept-code"
                  name="code"
                  required
                  pattern="^[A-Za-z0-9_-]{2,16}$"
                  placeholder="e.g., MEO"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="dept-contact" className="block text-sm font-medium text-slate-700">
                  Contact info
                </label>
                <input
                  id="dept-contact"
                  name="contactInfo"
                  maxLength={300}
                  placeholder="e.g., meo@rosario.gov.ph / Local 104"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="isExternalAgency" value="true" className="rounded border-slate-300" />
                  External reviewing agency (e.g., BFP)
                </label>
              </div>
            </div>
            <div>
              <label htmlFor="dept-desc" className="block text-sm font-medium text-slate-700">
                Description
              </label>
              <input
                id="dept-desc"
                name="description"
                maxLength={500}
                placeholder="Role in permit evaluation..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Create office"}
              </Button>
            </div>
          </form>
        </CardBody>
      ) : null}
    </Card>
  );
}

export function CreateRoutingRuleForm({
  permitTypes,
  departments,
}: {
  permitTypes: { id: string; name: string }[];
  departments: { id: string; department_name: string; department_code: string; is_active: boolean }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const formData = new FormData(e.currentTarget);
    const formEl = e.currentTarget;

    startTransition(async () => {
      const res = await upsertRoutingRuleAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Routing rule created.");
      formEl.reset();
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Configure routing rule"
        description="Define which departments review each permit type, sequence order (parallel if same sequence), and optional conditions."
        action={
          <Button size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {open ? "Close" : "New rule"}
          </Button>
        }
      />
      {message ? (
        <CardBody className="border-b border-slate-100 bg-emerald-50 text-sm text-emerald-900">{message}</CardBody>
      ) : null}
      {open ? (
        <CardBody>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rule-name" className="block text-sm font-medium text-slate-700">
                  Rule name *
                </label>
                <input
                  id="rule-name"
                  name="ruleName"
                  required
                  minLength={3}
                  placeholder="e.g., New Permit — Engineering Clearance"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="rule-permit-type" className="block text-sm font-medium text-slate-700">
                  Permit type *
                </label>
                <select
                  id="rule-permit-type"
                  name="permitTypeId"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {permitTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="rule-dept" className="block text-sm font-medium text-slate-700">
                  Target department *
                </label>
                <select
                  id="rule-dept"
                  name="departmentId"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.department_name} ({d.department_code}){!d.is_active ? " — Inactive" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="rule-cat" className="block text-sm font-medium text-slate-700">
                  Business category (optional)
                </label>
                <input
                  id="rule-cat"
                  name="businessCategory"
                  placeholder="Leave blank for all categories"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="rule-seq" className="block text-sm font-medium text-slate-700">
                  Review sequence (1 = first; same number = parallel)
                </label>
                <input
                  id="rule-seq"
                  name="reviewSequence"
                  type="number"
                  min={1}
                  max={50}
                  defaultValue={1}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="rule-min-emp" className="block text-sm font-medium text-slate-700">
                  Min employees condition (optional)
                </label>
                <input
                  id="rule-min-emp"
                  name="minEmployees"
                  type="number"
                  min={0}
                  placeholder="0"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 text-sm text-slate-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="isRequired" value="true" defaultChecked className="rounded border-slate-300" />
                Mandatory review (must finish before final BPLO review)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="isActive" value="true" defaultChecked className="rounded border-slate-300" />
                Rule active
              </label>
            </div>

            <div>
              <label htmlFor="rule-desc" className="block text-sm font-medium text-slate-700">
                Description
              </label>
              <input
                id="rule-desc"
                name="description"
                maxLength={1000}
                placeholder="When and why this department reviews..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save rule"}
              </Button>
            </div>
          </form>
        </CardBody>
      ) : null}
    </Card>
  );
}
