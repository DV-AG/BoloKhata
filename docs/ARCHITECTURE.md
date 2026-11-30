# BoloKhata Architecture

> **Status:** approved architecture, revised for the demonstrable-MVP scope (2026-11-30).
> Implementation progress is tracked in [ROADMAP.md](./ROADMAP.md). If a section here
> describes something not yet built, the roadmap says so.

BoloKhata is a voice-first, multilingual ledger ("khata") for Indian micro-businesses.
A shopkeeper speaks naturally in Hindi, English or Hinglish, for example
_"Ramesh ko dhai hazaar udhaar diye"_ ("I gave Ramesh ₹2,500 on credit"). BoloKhata
understands the sentence, reads it back, and records it only after the user confirms.

## 1. Goals and constraints

| Goal                  | What it means in practice                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| Demonstrable MVP      | Fully works with **zero paid services**: browser speech, rule-based NLU, Supabase Free, free hosting. |
| Voice is the product  | The mic is the primary control on every main screen. Typing and tapping are fallbacks.                |
| Financial accuracy    | Integer paise, append-only ledger, server-side validation, mandatory confirmation, atomic commits.    |
| Security              | Supabase Auth, Row-Level Security on every table, no direct client writes to money tables.            |
| Provider independence | The LLM, STT and TTS providers sit behind interfaces and are selected by environment variables.       |
| Honesty               | Demo data is clearly labelled. Opening a WhatsApp link is never recorded as "sent".                   |

**Out of MVP scope:** supplier payables, automated WhatsApp sending, advanced reports,
more regional languages, offline sync, phone OTP, PIN lock.

## 2. System overview

```
┌──────────────────────────── Browser (mobile-first PWA) ─────────────────────────────┐
│ Mic ─► SpeechInput adapter ─► transcript preview ─┐      SpeechOutput adapter ◄─ reply │
│        (Web Speech API | server STT, later)       │      (speechSynthesis)            │
│ Conversation state machine ◄──────────────────────┴──► Confirmation card + buttons   │
│ Typed input uses the SAME pipeline                                                   │
│                                                                                      │
│ DEMO MODE: Ledger engine (TypeScript) + sample data in this browser's storage        │
└──────────────┬───────────────────────────────────────────────────────────────────────┘
               │ HTTPS + Supabase session cookie (real mode only)
┌──────────────▼──────────────── Next.js route handlers (server) ──────────────────────┐
│ 1 verify session (getClaims)   2 rate limit   3 deterministic pre-pass (yes/no,     │
│ numbers, dates)   4 NLU: LLM (optional) or rule-based → strict schema               │
│ 5 cross-check + business rules  6 resolve customer (as the user, under RLS)         │
│ 7 dialogue decision: clarify | confirm | answer                                     │
│ 8 create_pending_action()  (secret key; validated again inside Postgres)            │
│ 9 on "haan"/tap: commit_pending_action() as the user → one atomic transaction       │
│ 10 response from templates; numbers come from SQL, never from the LLM               │
└──────────────┬───────────────────────────────────────────┬───────────────────────────┘
               │                                           │
     ┌─────────▼──────────┐                      ┌─────────▼──────────┐
     │ Supabase (Free)    │                      │ Optional providers │
     │ Postgres + RLS     │                      │ LLM, Sarvam STT    │
     │ Auth (Google, OTP) │                      │ (server-side keys) │
     └────────────────────┘                      └────────────────────┘
```

### Two modes, clearly separated

|                 | **Real mode**                                          | **Demo mode**                                                |
| --------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| Who             | Signed-in users (Google or email OTP)                  | Anyone, no account                                           |
| Data store      | Supabase Postgres, per-user, RLS                       | The visitor's own browser storage, seeded sample data        |
| Integrity rules | Enforced **in Postgres** (functions, constraints, RLS) | Mirrored by the TypeScript ledger engine (same test cases)   |
| NLU             | LLM if configured, otherwise rule-based                | Rule-based (no paid API exposed to anonymous visitors)       |
| Labelling       | Normal UI                                              | Persistent "Demo: sample data" banner, with a reset button   |
| Isolation       | RLS per `auth.uid()`                                   | Each browser has its own copy; nothing is shared or uploaded |

Demo mode needs no server configuration, so evaluators can try the full voice flow instantly.

## 3. Framework decisions

- **Next.js 16 (App Router, Turbopack), React 19, TypeScript strict, Tailwind CSS 4.**
- **`proxy.ts`** (Next 16's replacement for `middleware.ts`) refreshes the Supabase session.
- **Cache Components is disabled on purpose.** Every screen shows per-user financial data
  that must never be cached or prerendered with another user's content. Pages that read
  configuration or the session call `connection()` or use dynamic APIs.
- **Supabase JS + `@supabase/ssr`**: cookie-based sessions; identity is verified on the
  server with `auth.getClaims()`.
- **Zod 4** validates environment variables, API inputs and NLU output.
- **No UI kit dependency** in Phase 0. Components are hand-built on the design tokens, so the
  product does not look like a generic dashboard.

## 4. Repository structure

```
src/
  app/                    routes (pages + api/)
  components/             UI components (brand/, voice/, ledger/, ...)
  lib/
    config/               env parsing (pure), server config, public config
    domain/               PURE business logic: money, number/date parsing, validation, ledger engine
    nlu/                  NLU interface, rule-based parser, LLM providers, schema
    dialogue/             dialogue manager, response templates (hi / en / hinglish)
    voice/                speech input/output adapters
    supabase/             browser, server, admin clients + session proxy helper
    demo/                 demo store + seed data
  proxy.ts
supabase/
  migrations/             SQL migrations: the single source of truth for the schema
  tests/                  Supabase shim + SQL integrity tests
tests/
  unit/                   Vitest
  nlu/                    golden utterance set (Phase 2+)
  e2e/                    Playwright (Phase 4)
scripts/db-test.sh        runs migrations + SQL tests on a throwaway Postgres
docs/                     ARCHITECTURE.md, ROADMAP.md
```

## 5. Data model

All amounts are `bigint` **paise** (₹1 = 100 paise), and each entry is between 1 paise and ₹1 crore.
Business dates use **IST** (`public.today_ist()`). Every table has RLS with `user_id = auth.uid()`.

| Table             | Purpose                                                        | Client privileges                                         |
| ----------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| `profiles`        | Name, business name, language, UPI ID (created on sign-up)     | select; update own editable columns                       |
| `parties`         | Customers: name, normalized name, aliases, phone               | select, insert, update (no `user_id`, no delete; archive) |
| `pending_actions` | Server-created drafts awaiting confirmation (expire in 10 min) | **select only**                                           |
| `ledger_entries`  | Append-only: `gave`, `got`, `expense`, `reversal`              | **select only**; UPDATE blocked for every role by trigger |
| `reminders`       | One active payment deadline per customer                       | select; update `status` to `dismissed` only               |
| `audit_log`       | Record of every committed action                               | select only                                               |

**Derived views** (`security_invoker`, so RLS applies):

- `active_entries`: entries that are not reversals and have not been reversed.
- `party_balances`: `balance = Σ gave − Σ got` over active entries. A positive balance means the customer owes the user ("lena hai"); a negative balance is an advance.
- `entry_history`: every entry with its customer name, whether it has been reversed, and (for
  reversal rows) what was reversed. Used by history screens.
- `reminder_overview`: the reminder state is **derived from the current balance**: `settled`, `overdue`, `due_today`, `upcoming` or `dismissed`, with `outstanding_paise = max(balance, 0)`. Partial payments, full payments and reversals therefore update reminders automatically, with no stored counters to drift.

Ledger entry rules (CHECK constraints):

- `gave` and `got` need a customer.
- `expense` needs a category and has no customer.
- A `reversal` references exactly one entry. `reverses_entry_id` is UNIQUE, so no entry can be reversed twice.
- A customer must belong to the same user (composite foreign key).

## 6. The financial write path

The only way money data changes:

```
transcript ─► NLU ─► server validation ─► create_pending_action()  ─► read-back + confirm ─► commit_pending_action()
                                          (service role only;              (voice "haan"         (signed-in user;
                                           re-validates in SQL)             or ✅ tap)             one transaction)
```

1. **Creation.** `create_pending_action(user_id, intent, payload, source)` can be executed **only by the
   service role**. The server calls it with the user id taken from the verified session, never
   from the request body. The function validates everything again inside Postgres:
   - the payload is an object with only the allowed keys;
   - the amount is an integer within range;
   - dates are real dates within range;
   - the customer exists, belongs to the user and is not archived;
   - categories and payment modes are known values;
   - a reversal target exists, is not itself a reversal, and has not been reversed.

   Clients cannot insert or update `pending_actions` at all.

2. **Confirmation.** The client only ever holds the pending action **id**. The read-back text is
   generated from the stored payload, so what the user confirms is exactly what will be committed.
3. **Commit.** `commit_pending_action(id)` runs as the signed-in user (`auth.uid()`) and:
   - locks the row (`FOR UPDATE`);
   - returns the stored result if the action was already committed, so double taps and network
     retries are **idempotent**;
   - marks the action expired if it is past `expires_at`;
   - **re-validates** the payload, because state can change between creation and confirmation;
   - performs the intent;
   - writes the audit log;
   - marks the action committed.

   All of this happens in one transaction: any failure rolls back everything.

4. **Intents:** `record_gave` (optional due date, which creates a reminder in the same transaction),
   `record_got` (full or partial payment), `record_expense`, `reverse_entry`, `correct_entry`
   (reversal + replacement entry, atomically), and `set_due_date`. A `record_gave` or `record_got`
   may create a new customer, atomically, via `new_party_name`.
5. **Undo** is a `reverse_entry` that goes through the same confirmation flow.

These guarantees are covered by `supabase/tests/10_ledger_integrity.test.sql` (76 assertions),
which runs in CI against a real PostgreSQL server.

### API (real mode, Phase 1)

| Route                                                               | Purpose                                                                                                                 |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GET /api/ledger/dashboard`                                         | Dashboard summary (computed by `computeDashboard` from view data)                                                       |
| `GET/POST /api/ledger/parties`, `GET/PATCH /api/ledger/parties/:id` | Customers (customer details are not money and do not need confirmation)                                                 |
| `GET /api/ledger/entries[?partyId=]`                                | History from `entry_history` (newest first, up to 500)                                                                  |
| `POST /api/actions`                                                 | Validate, then `create_pending_action` (service role, verified user id). Returns the stored draft and read-back context |
| `POST /api/actions/:id/confirm` · `/cancel`                         | `commit_pending_action` / `cancel_pending_action` as the user                                                           |

All state-changing routes check that the `Origin` header matches the host (CSRF defence).
Pages: `/` landing, `/login`, `/demo/*` (demo mode), `/app/*` (signed-in), `/status`.
Both modes render the same screens through one `LedgerClient` interface
(`src/lib/ledger/contracts.ts`), backed by the API (real) or the in-browser engine (demo).

## 7. Voice pipeline (implemented in Phase 2)

```
tap mic ─► SpeechRecognition (hi-IN / en-IN; interim text shown live; up to 3 alternatives)
        ─► understand: rule-based parser in the browser (always)
                       └─ real mode + LLM configured: POST /api/nlu (server) → cross-checked → or rules
        ─► planner (browser, pure): clarify | propose | confirm | cancel | say
        ─► propose = client.proposeAction() → /api/actions → create_pending_action (SQL re-validates)
        ─► read-back card + speechSynthesis → listen again for "haan" / "nahi" / a correction
        ─► "haan" = client.confirmAction() → commit_pending_action (atomic, idempotent)
```

| Module                                    | Role                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/lib/voice/speech-input.ts`           | Web Speech API adapter, error mapping, permission state                                |
| `src/lib/voice/speech-output.ts`          | speechSynthesis adapter; picks a Hindi voice or stays silent                           |
| `src/lib/nlu/transliterate.ts`, `text.ts` | Devanagari → Latin (with schwa deletion), tokenising, phonetic keys                    |
| `src/lib/nlu/numbers.ts`                  | Deterministic Indian number parser                                                     |
| `src/lib/nlu/dates.ts`                    | Relative dates; "kal" resolved by tense or reported as ambiguous                       |
| `src/lib/nlu/rules.ts`                    | Rule-based interpretation (intent, direction, amount, customer, dates, category, mode) |
| `src/lib/nlu/resolve.ts`                  | Cross-script fuzzy customer matching                                                   |
| `src/lib/nlu/planner.ts`                  | Dialogue decisions, clarification slots, corrections, warnings                         |
| `src/lib/nlu/llm/*` + `src/app/api/nlu`   | Optional LLM extraction (server only)                                                  |
| `src/components/voice/*`                  | Conversation hook and voice sheet UI                                                   |

**Why planning runs in the browser.** The planner only _suggests_ an action. Every write still
goes through `/api/actions`. There, the server validates it and Postgres validates it again
inside `create_pending_action`. The user then confirms it before `commit_pending_action` runs.
A tampered browser can therefore do no more than a user filling in the form. Running the planner
in the browser lets demo mode and real mode share one pipeline. It also means no paid API is
needed for voice.

**LLM safety rules** (`src/lib/nlu/llm/schema.ts`):

- The model must return the _exact words_ it used for the amount and the name.
- The amount is re-parsed from those words by the deterministic parser.
- Words that don't occur in the transcript are discarded.
- If the LLM's amount disagrees with the rule parser's, the amount is dropped and the user is
  asked.
- Dates outside the allowed ranges are dropped.
- Refusals, timeouts or invalid JSON fall back to the rules.
- The sentence is wrapped as data, and the prompt tells the model to ignore instructions inside it.
- Demo mode never calls an LLM.

**Hinglish handling:**

- _kal_ (yesterday or tomorrow) is resolved by verb tense or asked about.
- Direction comes from postpositions and verbs: _ko … diye_ = credit given; _ne … diye_ /
  _se … mile_ = payment received; _le gaya_ = credit given.
- Honorifics are ignored when matching names.
- _"Ramesh ko 200 ki chai di"_ is credit, but _"mistri ko 600 diye"_ is an expense.

## 8. Conversation state

- **Client:** a typed state machine (`idle → listening → transcribing → thinking → clarifying |
confirming | answering → speaking → idle`, plus `error`). Every voice state has a visible
  equivalent with buttons.
- **Server:** stateless. Only the pending action, which lives in Postgres, can change money data,
  and it is re-validated when it is created and again when it is committed.
- **Filling missing details:** one missing detail is asked for at a time ("Kitne rupaye?", "How
  many rupees?"). After three failed attempts the app offers the pre-filled form.

## 9. Queries, reminders and WhatsApp

- **Spoken questions** map to fixed, parameterised queries: a customer's balance, today's or this
  week's totals, who owes the most, what is overdue, recent entries. Answers are built from
  templates using SQL results. The LLM never produces a number.
- **Reminders:** a due date is set when giving credit ("7 din mein lautayega", "will return it in
  7 days") or via `set_due_date`. The in-app reminder list shows derived states.
- **WhatsApp:** a `https://wa.me/<phone>?text=<message>` link with a polite localised message and,
  if the user saved a UPI ID, a `upi://pay` link. Opening the link records only
  `whatsapp_link_opened_at`, shown in the UI as "WhatsApp opened", **never as "sent"**.

## 10. Security and privacy

- **Authentication:** Supabase Auth with Google OAuth and email OTP. Phone OTP and PIN lock are deferred.
- **Authorisation:**
  - RLS on every table;
  - explicit REVOKEs of Supabase's default grants;
  - per-column grants;
  - functions are not executable unless granted;
  - all `SECURITY DEFINER` functions use `set search_path = ''` and check `auth.uid()`.
- **Secrets:** the secret key and the LLM and STT keys are server-only (`server-only` imports).
  `/api/health` exposes capabilities, never values.
- **Prompt-injection safety:** NLU output is data, never instructions. The LLM has no tools and
  cannot write, and every result is schema-validated and confirmed by the user.
- **Data minimisation:**
  - no audio is stored;
  - phone numbers are never sent to an LLM;
  - only the candidate customer names needed for matching are sent;
  - transcripts are not persisted in the MVP.
- **Headers:** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and
  `Permissions-Policy: microphone=(self)`. A nonce-based CSP comes in Phase 4.
- **Disclosure:** Chrome's Web Speech API sends audio to Google for recognition. The app says so
  before the first use of the microphone.

## 11. Error handling and fallbacks

| Failure                                    | Behaviour                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| No `SpeechRecognition` (Firefox, some iOS) | Typed input, with an explanation                                                             |
| Mic permission denied                      | Plain-language recovery steps, plus typed input                                              |
| Empty or garbled transcript                | "Dobara boliye" ("please say it again"); on the second failure, offer typing                 |
| LLM missing, failing, slow or invalid      | Retry once, then use the rule-based parser, then the pre-filled form                         |
| Validation disagreement                    | Ask a clarifying question; never guess                                                       |
| Commit network failure                     | Retry with the same pending id (idempotent); "Saved" is shown only after the server confirms |
| Pending action expired                     | Say so and ask the user to repeat                                                            |
| Supabase not configured                    | Demo mode only, with a clear notice                                                          |
| No Hindi TTS voice                         | Text-only feedback, with a visual cue                                                        |

## 12. Testing strategy

| Layer                        | Tool                                                           | Gate           |
| ---------------------------- | -------------------------------------------------------------- | -------------- |
| Pure domain logic            | Vitest (table-driven)                                          | CI, every push |
| Schema, RLS, integrity       | `scripts/db-test.sh` (PostgreSQL + Supabase shim)              | CI, every push |
| NLU accuracy                 | Golden utterance set (rule-based in CI; LLM optional, manual)  | CI for rules   |
| Demo engine parity           | The same scenarios as the SQL tests, run against the TS engine | CI             |
| End-to-end and accessibility | Playwright with mocked speech, plus axe                        | Phase 4        |

Accuracy targets for the golden set:

- ≥ 99% exact amounts;
- ≥ 97% correct direction;
- zero wrong amounts that pass validation unflagged.

## 13. Deployment (free tier)

- **Hosting:** Vercel Hobby. It is free for **non-commercial** use, which fits a prototype or demo.
  Alternatives are Netlify, or Cloudflare via OpenNext.
- **Database and auth:** Supabase Free. Migrations are applied by the owner (see the README).
- **CI:** GitHub Actions runs format, lint, typecheck, unit tests, database tests and build.

**Free-tier limitations (accepted for the MVP):**

- **Supabase Free:**
  - pauses after about a week without activity (reactivate it from the dashboard);
  - no automatic backups;
  - 500 MB database;
  - the built-in email sender is for testing only: heavily rate-limited, and it may deliver only
    to project team members' addresses. Configure custom SMTP to let outside evaluators use email
    OTP; Google sign-in avoids this.
- **Vercel Hobby:** non-commercial only; function duration limits.
- **Web Speech API:**
  - full support only in Chrome and Edge, including Android Chrome;
  - Safari on iOS is unreliable;
  - Firefox has none;
  - quality varies with accents and noise.
- **Device Hindi TTS voice:** varies, and some Android phones have none.

**Production requirements (later):**

- Supabase Pro (no pausing, backups, point-in-time recovery);
- a paid hosting plan for commercial use;
- custom SMTP and phone OTP (DLT registration in India);
- server-side STT (for example Sarvam) as the default for accuracy and iOS coverage;
- a nonce-based CSP, error monitoring and rate limiting with a shared store;
- a DPDP Act privacy notice, data export and account deletion.

## 14. External services and costs

| Service                      | Needed for             | MVP cost                                      |
| ---------------------------- | ---------------------- | --------------------------------------------- |
| Supabase Free                | Real accounts and data | ₹0                                            |
| Vercel Hobby                 | Hosting                | ₹0 (non-commercial)                           |
| Google Cloud OAuth client    | Google sign-in         | ₹0                                            |
| Web Speech / speechSynthesis | Voice                  | ₹0 (built into the browser)                   |
| LLM API                      | Better NLU (optional)  | ₹0 if unset; otherwise the provider's pricing |
| Sarvam AI                    | Server STT (optional)  | ₹0 if unset                                   |

No paid service is required for any feature in the MVP scope.
