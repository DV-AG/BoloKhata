/**
 * End-to-end tests of the packaged agent skill: runs the BUNDLED file
 * skills/bolokhata/scripts/bolokhata.mjs in a separate Node process, exactly
 * as an agent would. (`npm run check:skill` ensures the bundle is current.)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CLI = join(process.cwd(), "skills/bolokhata/scripts/bolokhata.mjs");
const TODAY = "2026-11-30";
let dir: string;
let data: string;

type Out = Record<string, unknown> & { ok: boolean; error?: { code: string } };

function run(...args: string[]): Out {
  try {
    const out = execFileSync(process.execPath, [CLI, ...args, "--data", data, "--today", TODAY], {
      encoding: "utf8",
      cwd: dir,
    });
    return JSON.parse(out) as Out;
  } catch (e) {
    const err = e as { stdout?: string };
    return JSON.parse(err.stdout ?? "{}") as Out;
  }
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "bolokhata-skill-"));
  data = join(dir, "ledger.json");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("skill folder", () => {
  it("is self-contained: no imports outside the bundle except node built-ins", () => {
    const src = readFileSync(CLI, "utf8");
    const imports = [...src.matchAll(/(?:^|\n)\s*import\s[^"']*["']([^"']+)["']/g)].map(
      (m) => m[1],
    );
    const requires = [...src.matchAll(/\brequire\(["']([^"']+)["']\)/g)].map((m) => m[1]);
    for (const spec of [...imports, ...requires]) {
      expect(spec, `unexpected external import ${spec}`).toMatch(/^node:/);
    }
    const files = readdirSync(join(process.cwd(), "skills/bolokhata"));
    expect(files).toEqual(
      expect.arrayContaining([
        "SKILL.md",
        "README.md",
        "THIRD_PARTY_NOTICES.md",
        "scripts",
        "references",
      ]),
    );
    const skill = readFileSync(join(process.cwd(), "skills/bolokhata/SKILL.md"), "utf8");
    expect(skill).toMatch(/^---\nname: bolokhata\ndescription: .+\n---\n/);
  });

  it("selftest passes", () => {
    expect(run("selftest")).toMatchObject({ ok: true, passed: true, failures: [] });
  });
});

describe("skill CLI", () => {
  it("requires init, then creates a ledger once", () => {
    expect(run("summary").error?.code).toBe("no_ledger");
    expect(
      run("init", "--business", "Sharma Kirana", "--upi", "sharma@okaxis", "--demo"),
    ).toMatchObject({
      ok: true,
      demo: true,
    });
    expect(run("init").error?.code).toBe("ledger_exists");
  });

  it("records a Hinglish entry only after confirmation", () => {
    const before = run("balance", "Ramesh");
    expect(before).toMatchObject({ customer: { balance: "₹2,300" } });
    const draft = run("say", "Ramesh ko dhai hazaar udhaar diye 7 din mein lautayega");
    expect(draft).toMatchObject({
      status: "awaiting_confirmation",
      readback: "Ramesh Kumar ko ₹2,500 udhaar diye",
    });
    expect(run("balance", "Ramesh")).toMatchObject({ customer: { balance: "₹2,300" } });
    // spoken correction replaces the draft
    const corrected = run("say", "2500 nahi 2000");
    expect(corrected).toMatchObject({
      readback: "Ramesh Kumar ko ₹2,000 udhaar diye",
      replaced_action_id: draft.action_id,
    });
    expect(run("say", "haan ji")).toMatchObject({ status: "saved" });
    expect(run("balance", "Ramesh")).toMatchObject({
      customer: { balance: "₹4,300" },
      due_date: "2026-12-07",
    });
    // double confirm is idempotent
    expect(run("confirm", corrected.action_id as string)).toMatchObject({
      status: "saved",
      already_saved: true,
    });
    expect(run("balance", "Ramesh")).toMatchObject({ customer: { balance: "₹4,300" } });
  });

  it("asks when unclear and accepts an option", () => {
    const q = run("say", "Sunita 300");
    expect(q).toMatchObject({ status: "needs_answer", slot: "direction" });
    expect(run("choose", "got")).toMatchObject({ readback: "Sunita Devi se ₹300 mile" });
    expect(run("say", "nahi")).toMatchObject({ status: "cancelled" });
    expect(run("balance", "Sunita")).toMatchObject({ customer: { balance: "₹3,000" } });
  });

  it("understands Devanagari and refuses accidental new customers in propose", () => {
    expect(run("say", "सुनीता से पाँच सौ मिले")).toMatchObject({
      readback: "Sunita Devi se ₹500 mile",
    });
    run("confirm");
    expect(run("propose", "got", "--amount", "100", "--customer", "Suresh").error?.code).toBe(
      "customer_not_found",
    );
    expect(run("propose", "gave", "--amount", "kuch", "--customer", "Ramesh").error?.code).toBe(
      "invalid_amount",
    );
    expect(
      run("propose", "gave", "--amount", "dedh sau", "--new-customer", "Suresh"),
    ).toMatchObject({
      readback: "Suresh ko ₹150 udhaar diye",
    });
    run("confirm");
    expect(run("customers")).toMatchObject({ count: 7 });
  });

  it("reverses and corrects through confirmed drafts", () => {
    const rev = run("reverse", "last");
    expect(rev.readback).toMatch(/Suresh · ₹150/);
    run("confirm");
    expect(run("balance", "Suresh")).toMatchObject({ customer: { balance: "₹0" } });
    expect(run("reverse", rev.action_id as string).error?.code).toBe("entry_not_found");

    const [latest] =
      (run("history", "--customer", "Sunita", "--limit", "1").entries as { id: string }[]) ?? [];
    expect(run("correct", latest!.id, "--amount", "400")).toMatchObject({
      intent: "correct_entry",
    });
    run("confirm");
    // Sunita: 3000 - 400 = 2600
    expect(run("balance", "Sunita")).toMatchObject({ customer: { balance: "₹2,600" } });
  });

  it("prepares (never sends) WhatsApp reminders with a UPI link", () => {
    const wa = run("whatsapp", "Gupta");
    expect(wa).toMatchObject({ status: "link_ready", sent: false, outstanding: "₹12,500" });
    expect(wa.whatsapp_link).toMatch(/^https:\/\/wa\.me\/919876500055\?text=/);
    expect(wa.upi_link).toBe("upi://pay?pa=sharma%40okaxis&pn=Sharma%20Kirana&am=12500.00&cu=INR");
    expect(run("whatsapp", "Irfan")).toMatchObject({ status: "nothing_due" });
  });

  it("summaries, reminders and formula-safe CSV export", () => {
    expect(run("summary")).toMatchObject({ ok: true, today: TODAY });
    const r = run("reminders");
    expect((r.reminders as { state: string }[]).map((x) => x.state)).toEqual([
      "due_today",
      "upcoming",
      "upcoming",
    ]);
    // Ramesh's overdue reminder was replaced by the new 7-day due date above.
    expect((r.reminders as { customer: string }[])[0]).toMatchObject({
      customer: "Gupta Hardware",
    });
    run("customer-add", "=HYPERLINK(1)");
    run("propose", "gave", "--amount", "10", "--customer", "=HYPERLINK(1)");
    run("confirm");
    const csv = run("export", "--csv").csv as string;
    expect(csv.split("\n")[0]).toContain('"date","kind","customer"');
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
  });

  it("never overwrites a damaged ledger", () => {
    const bad = join(dir, "bad.json");
    writeFileSync(bad, '{"format":"bolokhata-skill-ledger","version":1,"state":"oops"}');
    const out = JSON.parse(
      (() => {
        try {
          return execFileSync(process.execPath, [CLI, "summary", "--data", bad], {
            encoding: "utf8",
          });
        } catch (e) {
          return (e as { stdout: string }).stdout;
        }
      })(),
    );
    expect(out.error.code).toBe("corrupt_ledger");
    expect(readFileSync(bad, "utf8")).toContain('"state":"oops"');
  });
});
