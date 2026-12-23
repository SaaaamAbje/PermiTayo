"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "./Button";

/**
 * Accessible native <dialog> confirmation modal for client actions,
 * replacing browser-native window.confirm / window.prompt.
 */
export function ConfirmDialog({
  triggerLabel,
  triggerVariant = "secondary",
  triggerSize = "sm",
  disabled,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  requireReason,
  reasonLabel = "Reason",
  reasonPlaceholder = "Enter a brief reason...",
  onConfirm,
  children,
}: {
  triggerLabel: string;
  triggerVariant?: "primary" | "secondary" | "ghost" | "danger";
  triggerSize?: "sm" | "md" | "lg";
  disabled?: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  confirmVariant?: "primary" | "secondary" | "danger";
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  onConfirm: (reason?: string) => Promise<void> | void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    if (requireReason && reason.trim().length < 3) {
      setError("Please enter a reason (at least 3 characters).");
      return;
    }
    setError(null);
    setPending(true);
    try {
      await onConfirm(requireReason ? reason.trim() : undefined);
      setReason("");
      ref.current?.close();
    } catch {
      setError("Action could not be completed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={triggerVariant}
        size={triggerSize}
        disabled={disabled}
        onClick={() => {
          setError(null);
          ref.current?.showModal();
        }}
      >
        {children ?? triggerLabel}
      </Button>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 shadow-raised backdrop:bg-slate-900/50"
      >
        <div className="space-y-4 p-6">
          <h2 id={titleId} className="text-lg font-semibold text-slate-900">
            {title}
          </h2>
          <div id={descId} className="text-sm text-slate-600">
            {description}
          </div>

          {requireReason ? (
            <div>
              <label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium text-slate-800">
                {reasonLabel} <span className="text-red-600">*</span>
              </label>
              <textarea
                id={reasonId}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-card focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => ref.current?.close()}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={confirmVariant}
              disabled={pending}
              aria-busy={pending}
              onClick={handleConfirm}
            >
              {pending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Please wait…
                </>
              ) : (
                confirmLabel
              )}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
