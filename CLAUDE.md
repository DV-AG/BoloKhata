# CLAUDE.md: permanent instructions for BoloKhata

Read this file, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md)
before making changes. Also read [AGENTS.md](AGENTS.md): Next.js 16 differs from older versions;
check `node_modules/next/dist/docs/` before using a Next.js API.

## Product in one line

A voice-first, multilingual (Hindi / English / Hinglish) ledger for Indian micro-businesses. Voice is
the primary interface; every change to financial data is read back and confirmed by the user.

## Working agreement

- Work phase by phase as listed in `docs/ROADMAP.md`. **Stop at the end of each phase** and wait
  for the owner's approval.
- Develop on the assigned feature branch. **Never merge into `main`** without explicit approval.
- Commit at meaningful milestones with clear messages.
- **Never claim a feature works unless it is implemented and tested.** Tick a roadmap box only
  after verification. Report failures honestly, with output.
- Clearly distinguish real functionality from demo functionality, in the UI and in the docs.
- Document anything that needs manual configuration by the owner (README → "Manual setup").
- Do not purchase, subscribe to or require any paid service. Every integration must be optional,
  with a free fallback.

## Verification (required before every commit that ends a task or phase)

```bash
npm run verify   # format:check, lint, typecheck, unit tests, database tests, build
```

`npm run test:db` needs PostgreSQL 15+ server binaries locally, or `TEST_DATABASE_URL` pointing at
an **empty, disposable** database. Never run it against Supabase.

## Non-negotiable financial-integrity rules

1. **Money is integer paise** (`bigint` in SQL, the branded `Paise` type in TS). No floating-point
   rupees anywhere in storage or arithmetic. Use `src/lib/domain/money.ts`.
2. **`ledger_entries` is append-only.** Never add UPDATE/DELETE paths. Fix mistakes with a
   `reversal` (or `correct_entry`, which is reversal + replacement, atomically).
3. **Balances and reminder states are derived** (views `party_balances`, `reminder_overview`).
   Never store a running balance.
4. **The only write path for money:** server validation → `create_pending_action` (service role,
   re-validates in SQL) → user confirmation → `commit_pending_action` (as the user, atomic,
   idempotent, re-validates).
5. **Clients must never be able to create or modify pending actions or ledger entries directly.**
   Do not grant INSERT/UPDATE on those tables to `anon` or `authenticated`.
6. **The user id always comes from the verified session** (`auth.getClaims()` / `auth.uid()`), never
   from the request body.
7. **The LLM never produces numbers in answers** and never writes data. NLU output is untrusted
   input: validate it with Zod, cross-check amounts and names against the transcript, and ask a
   clarifying question when unsure.
8. **Opening a WhatsApp link is not "sent".** Only `whatsapp_link_opened_at` is recorded, and the
   UI says "WhatsApp opened".
9. Business dates use IST (`public.today_ist()` in SQL; the shared date helper in TS).
10. Keep the TS limits (`MAX_ENTRY_PAISE`, categories, allowed fields) in sync with the SQL
    migration. Change both together, with tests.

## Voice / NLU rules

- The rule-based parser (`src/lib/nlu`) must keep working with no API keys; the LLM is optional.
- `tests/unit/nlu-golden.test.ts` must stay green. Add a golden case for every phrasing bug fixed.
- Amounts are always produced by the deterministic number parser. LLM output is cross-checked
  against the transcript and the rule parser; on disagreement, ask the user.
- Voice never writes data directly: it produces an `ActionInput` that goes through
  `/api/actions` → `create_pending_action` → read-back → `commit_pending_action`.
- Never log or store transcripts or audio.

## Agent skill rules

- `skills/bolokhata/` must stay self-contained: at runtime it uses only its own files and Node built-ins.
- `skills/bolokhata/scripts/bolokhata.mjs` is generated: never edit it by hand. Change `skill-src/cli.ts` (or the shared `src/lib` code), then run `npm run build:skill`. `npm run verify` fails if the bundle is stale.
- The skill follows the same financial rules as the app: drafts need explicit confirmation, history is append-only, and amounts come from the deterministic parser.

## Database rules

- The schema lives only in `supabase/migrations/*.sql` (timestamped, never edited once shared;
  add a new migration instead).
- Every new table: `enable row level security`, owner-scoped policies, and an **explicit
  `revoke all ... from anon, authenticated`** followed by the minimal grants (Supabase grants
  broad defaults).
- Every new function: `set search_path = ''`, fully qualified names, then
  `revoke execute ... from public, anon, authenticated` and grant only what is needed.
  `SECURITY DEFINER` functions must check `auth.uid()` (or be service-role-only).
- Views exposing user data must use `with (security_invoker = true)`.
- Add tests to `supabase/tests/*.test.sql` for every rule (positive and negative cases).

## Code standards

- TypeScript strict; no `any` in app code. Validate external input (env, requests, NLU, storage)
  with Zod.
- Pure business logic goes in `src/lib/domain` (no React, no Next, no I/O) and gets unit tests.
- Server-only modules import `"server-only"`. Secrets are read only through
  `getServerConfig()`. Never log secrets, transcripts or amounts.
- Next.js 16: use `src/proxy.ts` (not `middleware.ts`). Cache Components is deliberately disabled.
  Pages that read config or the session must be dynamic (`await connection()` or dynamic APIs).
- UI: mobile-first, minimum 48px tap targets, WCAG AA contrast, never colour alone (always
  text/icon), visible focus, `prefers-reduced-motion` respected, everything voice-driven also
  doable by tap.
- Use the design tokens in `src/app/globals.css` (`paper`, `ink`, `brand`, `marigold`, `owed`,
  `received`). No new ad-hoc colours, no heavy gradients. Plain words over finance jargon
  ("Lena hai" / "To collect", not "Accounts receivable").
- User-facing copy exists in Hindi, English and Hinglish where the phase covers it.
- Formatting: Prettier (`npm run format`). Linting: ESLint (`next/core-web-vitals` + TypeScript).

## Dependencies

- Pin exact versions (`--save-exact`). Prefer versions released at least two weeks ago.
- Keep dependencies minimal; justify each new one in the commit message.
- Known issue: npm 10 crashes (`Cannot read properties of null (reading 'edgesOut')`) when adding
  vitest. If it happens, run the install once with `npx npm@11 install ...`; `npm ci` with npm 10
  works afterwards.

## Secrets

Never commit `.env*` files except `.env.example` (placeholders only). Never put keys in code,
tests, docs or commit messages.
