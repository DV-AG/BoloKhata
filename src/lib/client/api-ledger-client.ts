import type { LedgerClient } from "@/lib/ledger/contracts";
import { isErrorCode } from "@/lib/domain/validation";
import { ClientError } from "./client-error";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new ClientError("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
    throw new ClientError(isErrorCode(code) ? code : "server_error");
  }
  return body as T;
}

const post = <T>(path: string, data?: unknown) =>
  request<T>(path, { method: "POST", body: data === undefined ? undefined : JSON.stringify(data) });

/** Real mode: talks to our authenticated API (Supabase behind it). */
export function createApiLedgerClient(): LedgerClient {
  return {
    mode: "real",
    getDashboard: () => request("/api/ledger/dashboard"),
    listBalances: (o) => request(`/api/ledger/parties${o?.includeArchived ? "?archived=1" : ""}`),
    getPartyDetail: (id) => request(`/api/ledger/parties/${encodeURIComponent(id)}`),
    listEntries: (o) =>
      request(
        `/api/ledger/entries${o?.partyId ? `?partyId=${encodeURIComponent(o.partyId)}` : ""}`,
      ),
    createParty: (input) => post("/api/ledger/parties", input),
    updateParty: (id, input) =>
      request(`/api/ledger/parties/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    proposeAction: (input) => post("/api/actions", input),
    confirmAction: (id) => post(`/api/actions/${encodeURIComponent(id)}/confirm`),
    cancelAction: (id) => post(`/api/actions/${encodeURIComponent(id)}/cancel`),
  };
}
