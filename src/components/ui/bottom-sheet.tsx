"use client";

import * as React from "react";

/** Phone menu surface. Choosing anything inside, or tapping away, closes it. */
export function BottomSheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative w-full rounded-t-2xl border-t border-border bg-card p-3 pb-[calc(env(safe-area-inset-bottom)+12px)] animate-in slide-in-from-bottom duration-200"
      >
        {children}
      </div>
    </div>
  );
}
