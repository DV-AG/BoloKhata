# BoloKhata Roadmap

Outcome-based milestones. A box is ticked **only** when the item is implemented
**and** verified (tests, or a documented manual check). Each phase ends with
`npm run verify` passing, a commit, and an approval checkpoint with the project owner.

Legend: `[x]` done and verified · `[ ]` not done · _(manual)_ requires the owner's action

---

## Phase 0: Project foundation and configuration ✅

**Outcome:** a correctly configured, tested and buildable foundation, with the database integrity
model proven by tests.

- [x] Next.js 16 + React 19 + TypeScript (strict) + Tailwind CSS 4 scaffold
- [x] Pinned, stable dependency versions; `npm ci` works
- [x] Scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:db`, `format`, `verify`
- [x] Environment parsing with Zod; every integration optional; capability report without secrets
- [x] `.env.example` documenting every variable
- [x] Supabase clients: browser, server (cookie session), admin (server-only), session refresh in `src/proxy.ts`
- [x] Database migration: profiles, parties, pending actions, append-only ledger, reminders, audit log
- [x] RLS + explicit privilege model (no direct client writes to money tables)
- [x] `create_pending_action` (service role only, validates in SQL), `commit_pending_action` (atomic, idempotent, re-validating), `cancel_pending_action`, `mark_whatsapp_link_opened`
- [x] Derived views: `active_entries`, `party_balances`, `reminder_overview`
- [x] SQL integrity test suite (76 assertions) on a throwaway PostgreSQL with a Supabase shim
- [x] Money primitives (integer paise, Indian formatting) with unit tests
- [x] Brand foundation: palette, typography (Baloo 2 + Mukta, Latin + Devanagari), logo, app icon, PWA manifest
- [x] Security headers (`Permissions-Policy: microphone=(self)`, `nosniff`, `DENY` framing)
- [x] `/api/health` capability endpoint
- [x] GitHub Actions CI (format, lint, typecheck, unit, database, build)
- [x] Documentation: README, CLAUDE.md, ARCHITECTURE.md, ROADMAP.md
- [ ] _(manual)_ Create a Supabase project and apply the migration (see the README)
- [ ] _(manual)_ Configure Google OAuth and email OTP in Supabase (see the README)

## Phase 1: Functional ledger, customer management and dashboard ✅ (real mode pending the owner's check)

**Outcome:** a user can sign in (or open demo mode), add customers, record credit, payments and
expenses through forms with confirmation, and see correct balances. This is the base the voice
pipeline will drive.

- [x] Typed data-access layer (server-side, as the user); Supabase rows validated with Zod
- [x] Shared TypeScript validation mirroring the SQL rules (same limits, same error codes)
- [x] `POST /api/actions` (validate → `create_pending_action`), `POST /api/actions/:id/confirm`, `POST /api/actions/:id/cancel`, plus read APIs under `/api/ledger/*`
- [x] Same-origin (CSRF) check on every state-changing API route
- [x] Auth: Google sign-in + email OTP (6-digit code, with a magic-link fallback), callback route, sign-out, `/app/*` protected in `proxy.ts` and again in the layout
- [x] Demo mode at `/demo`: TypeScript ledger engine + browser storage + realistic seed data + "Demo" banner + reset
- [x] Demo engine parity tests (the same scenarios as the SQL suite)
- [x] New migration `entry_history` view (with SQL tests)
- [x] App shell: header, language switcher (Hinglish / हिंदी / English), demo banner, bottom navigation with a central "new entry" button
- [x] Dashboard: total to collect, advances, today and this-month totals, payments due, who owes most, recent entries, quick actions
- [x] Customers: search, balances, add/edit/archive (with a warning when money is still owed), detail page with history and due date
- [x] Manual entry forms (gave / got / expense, new customer inline) using the pending-action confirmation flow
- [x] History with filters; reversal ("Entry hatayein" and toast "Undo") and correction flows, both confirmed
- [x] Components: Amount, BalanceBadge, EntryRow, ConfirmationCard, CustomerPicker, Sheet, Toast, EmptyState
- [x] Unit and DB tests updated; `npm run verify` passes
- [x] Browser walkthrough of demo mode (Playwright, 360px and 390px widths, no console errors)
- [ ] _(manual)_ Apply migration `20261201000000_entry_history.sql` to your Supabase project
- [ ] _(manual)_ Real-mode check against your Supabase project (README → "Check real mode"). Real
      mode was verified here only with unit tests and signed-out route checks, because this cloud
      environment cannot run Supabase.

Known limits (accepted for the MVP): history screens load up to 500 entries (no pagination yet);
demo data is per browser and not synchronised between tabs.

## Phase 2: End-to-end voice interaction, intent recognition and confirmation

**Outcome:** speak "Ramesh ko 500 rupaye udhaar diye" → hear and see the read-back → say "haan" →
the entry is saved. Works in demo mode with no keys.

- [ ] SpeechInput adapter (Web Speech API, `hi-IN` default, interim results, alternatives) + capability detection
- [ ] Microphone permission handling (prompt / granted / denied / unsupported) with recovery guidance
- [ ] SpeechOutput adapter (speechSynthesis, Hindi voice selection, fallback to text)
- [ ] Indian number parser (sau, hazaar, lakh, crore, dedh, dhai, sava, saade, paune, "1.5k", digits, Devanagari digits)
- [ ] Relative date parser (aaj, kal by tense, parson, agle hafte, "7 din mein", dates)
- [ ] Rule-based NLU: intents, direction, amount, customer mention, due date, category
- [ ] NLU interface + optional LLM providers (`anthropic`, `openai-compatible`) with timeout and fallback
- [ ] Cross-checks, customer resolution (fuzzy + aliases), clarification questions, anomaly prompts
- [ ] Confirm / deny / correct by voice ("haan", "nahi", "500 nahi 600")
- [ ] Conversation state machine + UI: big mic button, listening and processing animations, live transcript, conversation feed
- [ ] Typed-input fallback through the same pipeline
- [ ] `POST /api/converse` (auth, rate limit, NLU, validation, pending action)
- [ ] Golden utterance set (≥ 150 Hindi/English/Hinglish cases) passing the accuracy targets with rule-based NLU
- [ ] `npm run verify` passes

## Phase 3: Financial queries, reminders and WhatsApp

**Outcome:** ask "Ramesh ka kitna baaki hai?" ("how much does Ramesh owe?") and hear the right
answer; set deadlines; send polite WhatsApp reminders.

- [ ] Voice queries: customer balance, today/week totals, who owes most, overdue list, recent entries
- [ ] Answer templates (hi / en / hinglish); numbers only from the database
- [ ] Due dates by voice and form; reminder list with derived states (overdue / due today / upcoming / settled)
- [ ] WhatsApp reminder message generator (localised, optional UPI link) + `wa.me` deep link
- [ ] Record "WhatsApp opened" (never "sent"); UI wording reviewed
- [ ] Settings: language, business name, UPI ID
- [ ] Tests for the query mapping and message generation; `npm run verify` passes

## Phase 4: Testing, interface refinement and deployment

**Outcome:** a polished, accessible, deployed demo.

- [ ] Playwright end-to-end tests with mocked speech (voice entry, correction, query, reminder)
- [ ] Accessibility audit (axe + manual screen reader pass), 200% text zoom, colour-independent states
- [ ] Visual polish, motion, empty and error states; Hindi copy review
- [ ] Nonce-based Content-Security-Policy
- [ ] NLU daily rate limit enforced
- [ ] Deployment guide verified on Vercel Hobby + Supabase Free _(manual: owner's accounts)_
- [ ] Demo script for evaluators
- [ ] Known-limitations section updated with measured results

## Deferred (post-MVP)

Supplier payables · automated WhatsApp (Cloud API) · Sarvam STT/TTS integration · advanced
reports/PDF · more regional languages · offline sync · phone OTP · PIN lock · CSV export and
account deletion UI.
