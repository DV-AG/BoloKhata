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

## Phase 2: End-to-end voice interaction, intent recognition and confirmation ✅

**Outcome:** speak "Ramesh ko 500 rupaye udhaar diye" → hear and see the read-back → say "haan" →
the entry is saved. Works in demo mode with no keys.

- [x] SpeechInput adapter (Web Speech API, `hi-IN` for Hinglish/Hindi, `en-IN` for English, interim results, up to 3 alternatives) + capability detection
- [x] Microphone errors (permission denied / no speech / no mic / network / unsupported browser) with plain-language recovery guidance
- [x] SpeechOutput adapter (speechSynthesis, Hindi voice selection, silent text-only fallback when no Hindi voice)
- [x] Indian number parser (sau, hazaar, lakh, crore, dedh, dhai, sava, saade, paune, "1.5k", digits, Devanagari digits and words)
- [x] Relative date parser (aaj, kal resolved by tense or asked, parso, "N din pehle/mein", agle hafte/mahine, "15 tareekh", "15 december", weekdays)
- [x] Devanagari → Latin transliteration with Hindi schwa deletion, tolerant phonetic keys
- [x] Rule-based NLU: intents, direction, amount, customer mention, due date, category, payment mode, corrections
- [x] NLU interface + optional LLM providers (`anthropic`, `openai-compatible`) with timeout, schema validation, cross-checks and rule-based fallback (tested with mocks only; no live API was called)
- [x] Customer resolution (cross-script fuzzy matching, honorifics), clarification questions with tap options, anomaly warnings (large amount, overpayment, likely duplicate)
- [x] Confirm / deny / correct by voice ("haan", "nahi", "500 nahi 600", "Sunita ko", "mile the"); hands-free loop (listens again after asking)
- [x] Voice UI: mic in the bottom navigation and on the dashboard, listening/thinking animations, live transcript, conversation feed, read-back card with warnings
- [x] Typed-input fallback through the same pipeline
- [x] `POST /api/nlu` (auth, same-origin, daily limit, LLM + cross-check, rules fallback). Design change: planning runs in the browser and every write still goes through `/api/actions` + `commit_pending_action`, so no `/api/converse` was needed
- [x] Golden utterance set: 181 cases (132 hand-written + 49 generated), 100% passing with rule-based NLU
- [x] Planner unit tests; browser walkthrough with faked speech APIs (`tests/e2e/manual/voice-flow.cjs`)
- [x] `npm run verify` passes
- [ ] _(manual)_ Try voice on a real phone (Android Chrome) and report phrases that are misunderstood

Known limits: the golden set was written by the developers and the rules were tuned against it, so
real-world accuracy (accents, noise, unusual phrasing) is not yet measured. Browser speech
recognition quality varies by device and is not under BoloKhata's control. Spoken questions
("kitna baaki hai?") get an honest "coming in the next update" reply until Phase 3.

## Phase 3: Financial queries, reminders and WhatsApp

**Outcome:** ask "Ramesh ka kitna baaki hai?" ("how much does Ramesh owe?") and hear the right
answer; set deadlines; send polite WhatsApp reminders.

- [ ] Voice queries (the NLU already detects them): customer balance, today/week totals, who owes most, overdue list, recent entries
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
- [ ] NLU daily rate limit in a shared store (Phase 2 has a per-instance in-memory limit)
- [ ] Deployment guide verified on Vercel Hobby + Supabase Free _(manual: owner's accounts)_
- [ ] Demo script for evaluators
- [ ] Known-limitations section updated with measured results

## Agent skill package ✅

- [x] `skills/bolokhata/`: self-contained agent skill (SKILL.md, references, bundled zero-dependency CLI with a local JSON ledger)
- [x] Same engine as the app: confirmed drafts, append-only history, deterministic Indian-number parser, Hinglish conversation planner
- [x] Extras available in the skill before the app: balance and summary questions, a reminders list, WhatsApp reminder text with `wa.me` and UPI links (prepared, never sent), CSV export
- [x] Tests: bundled CLI end to end (`tests/unit/skill-cli.test.ts`), stale-bundle check in `verify`, run from an isolated unzipped copy
- [ ] _(owner)_ Choose a licence and publish on the marketplace

## Deferred (post-MVP)

Supplier payables · automated WhatsApp (Cloud API) · Sarvam STT/TTS integration · advanced
reports/PDF · more regional languages · offline sync · phone OTP · PIN lock · CSV export and
account deletion UI.
