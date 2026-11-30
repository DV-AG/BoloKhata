"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

interface ToastOptions {
  message: string;
  tone?: "success" | "info" | "error";
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

const ToastContext = createContext<(t: ToastOptions) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const show = useCallback((t: ToastOptions) => setToast({ ...t, id: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.durationMs ?? 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const tone =
    toast?.tone === "error"
      ? "bg-owed text-surface"
      : toast?.tone === "info"
        ? "bg-ink text-paper"
        : "bg-brand text-paper";

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-4"
      >
        {toast && (
          <div
            key={toast.id}
            className={`toast-in pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-lg ${tone}`}
          >
            <span className="font-medium">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  setToast(null);
                }}
                className="min-h-11 shrink-0 rounded-xl bg-paper/15 px-3 font-semibold underline-offset-2 hover:underline"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
