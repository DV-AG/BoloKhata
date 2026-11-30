"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { XIcon } from "./icons";

/**
 * Accessible bottom sheet built on the native <dialog> element
 * (focus trapping, Escape to close and inert background come for free).
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
      className="sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[1.75rem] bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/40 sm:mx-auto sm:mb-auto sm:max-w-lg sm:rounded-[1.75rem]"
    >
      {open && (
        <div className="flex flex-col gap-5 px-4 pb-6 pt-3 sm:px-6">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-ink/5"
              aria-label={closeLabel}
            >
              <XIcon />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
