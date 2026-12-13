"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** "center" for modals, "left" for the mobile navigation drawer, "top" for search */
  placement?: "center" | "left" | "top";
  className?: string;
  hideTitle?: boolean;
}

/**
 * Modal dialog on the native <dialog> element: focus moves inside, Escape closes, the page
 * behind is inert, and focus returns to the trigger on close.
 */
export function Dialog({ open, onClose, title, description, children, footer, placement = "center", className, hideTitle }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "m-0 max-h-none max-w-none border-line bg-surface p-0 text-ink shadow-overlay backdrop:bg-ink/40",
        placement === "center" &&
          "fixed top-1/2 left-1/2 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-panel border",
        placement === "top" &&
          "fixed top-[10vh] left-1/2 w-[min(40rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-panel border",
        placement === "left" && "fixed top-0 left-0 h-dvh w-[min(18rem,86vw)] border-r",
        className,
      )}
    >
      {open && (
        <div className="flex h-full max-h-[inherit] flex-col">
          <div className={cn("flex items-start justify-between gap-3 px-4 pt-4", hideTitle && "sr-only")}>
            <div>
              <h2 id={titleId} className="text-h2 font-semibold">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-small text-ink-3">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex size-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
