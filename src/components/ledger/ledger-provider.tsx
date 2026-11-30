"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createApiLedgerClient } from "@/lib/client/api-ledger-client";
import { createDemoLedgerClient, type DemoLedgerClient } from "@/lib/demo/demo-ledger-client";
import { browserStorage } from "@/lib/demo/storage";
import type { LedgerClient } from "@/lib/ledger/contracts";

export type LedgerMode = "real" | "demo";

interface LedgerContextValue {
  client: LedgerClient | null;
  mode: LedgerMode;
  basePath: "/app" | "/demo";
  /** Increments after every successful write; queries re-run when it changes. */
  version: number;
  invalidate: () => void;
  resetDemo?: () => void;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({ mode, children }: { mode: LedgerMode; children: ReactNode }) {
  // The demo client reads the visitor's localStorage, so it only exists in the
  // browser. The server render (client = null) shows the same loading state.
  const [client] = useState<LedgerClient | null>(() =>
    mode === "real"
      ? createApiLedgerClient()
      : typeof window === "undefined"
        ? null
        : createDemoLedgerClient({ storage: browserStorage() }),
  );
  const [version, setVersion] = useState(0);

  const invalidate = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo<LedgerContextValue>(
    () => ({
      client,
      mode,
      basePath: mode === "real" ? "/app" : "/demo",
      version,
      invalidate,
      resetDemo:
        mode === "demo"
          ? () => {
              (client as DemoLedgerClient | null)?.reset();
              invalidate();
            }
          : undefined,
    }),
    [client, mode, version, invalidate],
  );
  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error("useLedger must be used inside LedgerProvider");
  return ctx;
}

interface QueryState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/**
 * Runs `fetcher` with the ledger client; re-runs after any write (version
 * change) or when `deps` change. Keeps the previous data while reloading.
 */
export function useLedgerQuery<T>(
  fetcher: (client: LedgerClient) => Promise<T>,
  deps: readonly unknown[] = [],
): QueryState<T> {
  const { client, version } = useLedger();
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify([version, nonce, ...deps]);
  const [result, setResult] = useState<{ key: string; data?: T; error: unknown } | null>(null);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    fetcher(client).then(
      (data) => !cancelled && setResult({ key, data, error: null }),
      (error: unknown) => !cancelled && setResult((r) => ({ key, data: r?.data, error })),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, key]);

  return {
    data: result?.data,
    error: result?.key === key ? result.error : null,
    loading: !client || result?.key !== key,
    reload: () => setNonce((n) => n + 1),
  };
}
