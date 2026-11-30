import { beforeEach, describe, expect, it, vi } from "vitest";

// --- mocks for the privileged client and session -------------------------
const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({ rpc }),
}));

import { safeNextPath } from "@/lib/auth/next-path";
import { assertSameOrigin, codeFromDbError } from "@/lib/server/http";
import { proposeAction } from "@/lib/server/ledger-repo";
import { balanceRow, entryHistoryRow, pendingActionRow, reminderRow } from "@/lib/server/rows";
import type { SessionUser } from "@/lib/server/session";
import { LedgerError } from "@/lib/domain/validation";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const P = "bbbbbbbb-0000-4000-8000-000000000002";

describe("row parsing (PostgREST JSON shapes)", () => {
  it("parses party_balances rows", () => {
    expect(
      balanceRow.parse({
        party_id: P,
        user_id: A,
        name: "Ramesh",
        phone: null,
        archived_at: null,
        total_gave_paise: 100000,
        total_got_paise: 40000,
        balance_paise: 60000,
        last_entry_date: "2026-11-30",
        entry_count: 2,
      }),
    ).toMatchObject({ partyId: P, balancePaise: 60000, entryCount: 2 });
  });
  it("parses entry_history and reminder rows", () => {
    expect(
      entryHistoryRow.parse({
        id: P,
        user_id: A,
        party_id: null,
        kind: "reversal",
        amount_paise: 500,
        entry_date: "2026-11-30",
        category: null,
        note: null,
        payment_mode: null,
        source: "voice",
        pending_action_id: null,
        reverses_entry_id: A,
        created_at: "2026-11-30T10:00:00+00:00",
        party_name: null,
        reversed_by_entry_id: null,
        reverses_kind: "expense",
        reverses_category: "rent",
      }),
    ).toMatchObject({ kind: "reversal", reversesKind: "expense", reversesCategory: "rent" });
    expect(
      reminderRow.parse({
        reminder_id: A,
        user_id: A,
        party_id: P,
        party_name: "Sita",
        party_phone: "+919876543210",
        due_date: "2026-12-01",
        note: null,
        status: "active",
        whatsapp_link_opened_at: null,
        outstanding_paise: 100,
        state: "upcoming",
      }),
    ).toMatchObject({ state: "upcoming", outstandingPaise: 100 });
  });
  it("rejects unexpected values", () => {
    expect(() =>
      pendingActionRow.parse({
        id: A,
        intent: "drop_table",
        payload: {},
        source: "voice",
        status: "pending",
        result: null,
        created_at: "x",
        expires_at: "y",
      }),
    ).toThrow();
  });
});

describe("error mapping", () => {
  it("uses the SQL hint or message prefix", () => {
    expect(
      codeFromDbError({ code: "P0001", message: "invalid_amount: x", hint: "invalid_amount" }),
    ).toBe("invalid_amount");
    expect(codeFromDbError({ message: "already_reversed: this entry..." })).toBe(
      "already_reversed",
    );
    expect(codeFromDbError({ code: "42501", message: "permission denied" })).toBe(
      "not_authenticated",
    );
    expect(codeFromDbError({ message: "boom" })).toBe("server_error");
  });
});

describe("CSRF origin check", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost:3000/api/actions", { method: "POST", headers });
  it("accepts same-origin requests", () => {
    expect(() =>
      assertSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" })),
    ).not.toThrow();
  });
  it.each([
    [{ host: "localhost:3000" }],
    [{ origin: "https://evil.example", host: "localhost:3000" }],
    [{ origin: "null", host: "localhost:3000" }],
  ])("rejects %j", (h) => {
    expect(() => assertSameOrigin(req(h))).toThrow();
  });
});

describe("post-login redirect", () => {
  it.each([
    ["/app/customers", "/app/customers"],
    [null, "/app"],
    ["https://evil.example", "/app"],
    ["//evil.example", "/app"],
    ["/\\evil.example", "/app"],
  ])("%s -> %s", (input, out) => {
    expect(safeNextPath(input)).toBe(out);
  });
});

describe("proposeAction (real mode)", () => {
  const userSupabase = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { name: "Ramesh" }, error: null }) }),
      }),
    }),
  };
  const user = { userId: A, email: null, supabase: userSupabase } as unknown as SessionUser;
  const row = (payload: Record<string, unknown>) => ({
    id: P,
    user_id: A,
    intent: "record_gave",
    payload,
    source: "manual",
    status: "pending",
    result: null,
    created_at: "2026-11-30T06:00:00Z",
    expires_at: "2026-11-30T06:10:00Z",
  });

  beforeEach(() => rpc.mockReset());

  it("uses the verified user id and returns read-back context", async () => {
    const payload = { party_id: P, amount_paise: 500, entry_date: "2026-11-30" };
    rpc.mockResolvedValue({ data: row(payload), error: null });
    const r = await proposeAction(
      user,
      { intent: "record_gave", payload, source: "manual" },
      "2026-11-30",
    );
    expect(rpc).toHaveBeenCalledWith("create_pending_action", {
      p_user_id: A,
      p_intent: "record_gave",
      p_payload: payload,
      p_source: "manual",
    });
    expect(r.context.partyName).toBe("Ramesh");
    expect(r.action.status).toBe("pending");
  });

  it("rejects invalid payloads before touching the database", async () => {
    await expect(
      proposeAction(
        user,
        {
          intent: "record_gave",
          payload: { party_id: P, amount_paise: 0, entry_date: "2026-11-30" },
          source: "manual",
        },
        "2026-11-30",
      ),
    ).rejects.toBeInstanceOf(LedgerError);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps database rejections to error codes", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: {
        code: "P0001",
        message: "party_not_found: customer not found",
        hint: "party_not_found",
      },
    });
    await expect(
      proposeAction(
        user,
        {
          intent: "record_got",
          payload: { party_id: P, amount_paise: 5, entry_date: "2026-11-30" },
          source: "manual",
        },
        "2026-11-30",
      ),
    ).rejects.toMatchObject({ code: "party_not_found" });
  });
});

describe("authReason", () => {
  it("cleans and caps Supabase messages", async () => {
    const { authReason } = await import("@/lib/auth/auth-reason");
    expect(authReason("Token has expired or is invalid")).toBe("Token has expired or is invalid");
    expect(authReason("<b>x</b>")).toBe("bx/b");
    expect(authReason("a".repeat(500))).toHaveLength(160);
    expect(authReason(null)).toBeNull();
    expect(authReason("   ")).toBeNull();
  });
});
