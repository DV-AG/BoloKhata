# BoloKhata

**Bolo, aur khata likh jaaye.** _Speak, and your ledger writes itself._

BoloKhata is a voice-first, multilingual financial assistant for Indian shopkeepers, freelancers and
micro-business owners. You say _"Ramesh ko dhai hazaar udhaar diye"_ ("I gave Ramesh ₹2,500 on
credit") and BoloKhata reads it back. It records the entry only when you say _"haan"_ ("yes").

> **Project status: Phase 2 complete.** Voice entry works in Hinglish, Hindi and English, with
> clarifying questions, spoken corrections and read-back confirmation, plus everything from Phase
> 1 (customers, entries, corrections, dashboard, sign-in, demo mode). Spoken _questions_ and
> reminders arrive in Phase 3. See [docs/ROADMAP.md](docs/ROADMAP.md) for exactly what works today.

## Using voice

- Tap the **mic** in the bottom bar or on the dashboard and speak naturally, for example:
  - "Ramesh ko dhai hazaar udhaar diye" (you gave Ramesh ₹2,500 on credit)
  - "सुनीता से पाँच सौ मिले" (you received ₹500 from Sunita)
  - "Gupta ji ne 1200 UPI se bheje" (Gupta ji sent ₹1,200 by UPI)
  - "auto ka kharcha 250" (₹250 spent on auto fare)
  - "pichhli entry hatao" (remove the last entry)
- BoloKhata reads the entry back and waits. Say **"haan"** (yes) to save or **"nahi"** (no) to
  drop it, or say a correction such as "500 nahi 600" or "Sunita ko".
- If something is unclear (who, how much, given or received, which _kal_), it asks, and you can
  answer by voice or tap.
- **Browsers:** voice works in Chrome and Edge, including Android Chrome. In other browsers, or
  without a microphone, type the same sentence into the box under the mic.
- **Privacy:** in Chrome, speech is converted to text by Google's servers. BoloKhata never stores
  audio.
- Dictation tools that type into text boxes (for example Wispr Flow) also work with the typed box.

## What BoloKhata will do (MVP scope)

- Manage customers, with automatic outstanding balances
- Record credit given (udhaar), full or partial payments received, and business expenses, by voice
- Read back every financial change and require confirmation
- Answer spoken questions ("Ramesh ka kitna baaki hai?", "How much does Ramesh owe?")
- Set payment deadlines, show in-app reminders, and generate WhatsApp reminder messages
- Keep transaction history with corrections and reversals (nothing is ever silently edited)
- Speak Hindi, English and Hinglish, including Indian number words (dedh sau, dhai hazaar, do lakh)
- Offer a **demo mode** with sample data, with no account needed

## How it is built

| Layer                | Choice                                                                    |
| -------------------- | ------------------------------------------------------------------------- |
| App                  | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4    |
| Data and auth        | Supabase Postgres + Supabase Auth (Google, email OTP), Row-Level Security |
| Voice                | Browser Web Speech API + speechSynthesis (Sarvam AI optional, later)      |
| Speech understanding | Free rule-based parser; optional LLM via any provider (env-configured)    |
| Tests                | Vitest; SQL integrity tests on real PostgreSQL; Playwright (Phase 4)      |

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design, especially §6, "The financial
write path".

## Quick start (no accounts, no keys)

Requirements: **Node.js 20.9+** (22 recommended, see `.nvmrc`) and npm.

```bash
npm ci
```

```bash
npm run dev
```

Open http://localhost:3000 and choose **Demo dekhein** (Try the demo). With no environment
variables, only demo mode is available. `/status` lists which integrations are configured.

### Two modes

|         | **Demo** (`/demo`)                                                               | **Your ledger** (`/app`)                                            |
| ------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Account | Not needed                                                                       | Google or email code                                                |
| Data    | Sample data, stored only in this browser (Reset restores it)                     | Your Supabase database                                              |
| Rules   | Same validation and confirmation rules, enforced by the TypeScript ledger engine | Enforced inside Postgres (RLS, validated functions, atomic commits) |

### Useful scripts

| Command             | What it does                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| `npm run dev`       | Development server                                                        |
| `npm run build`     | Production build                                                          |
| `npm run lint`      | ESLint                                                                    |
| `npm run typecheck` | Generate Next route types, then `tsc --noEmit`                            |
| `npm test`          | Unit tests (Vitest)                                                       |
| `npm run test:db`   | Applies migrations to a throwaway PostgreSQL and runs SQL integrity tests |
| `npm run format`    | Prettier                                                                  |
| `npm run verify`    | All of the above, as run in CI                                            |

`npm run test:db` needs PostgreSQL 15+ server binaries (`initdb`, `pg_ctl`, `psql`) on your machine.
Alternatively, set `TEST_DATABASE_URL` to an **empty, disposable** database. Never point it at your
Supabase project: the test shim creates roles and tables.

## Configuration

All variables are optional and documented in [.env.example](.env.example).

```bash
cp .env.example .env.local
```

| Variable                                                           | Enables                                                |
| ------------------------------------------------------------------ | ------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Real accounts and saved data                           |
| `SUPABASE_SECRET_KEY` (server only)                                | Recording entries (creating validated pending actions) |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`         | Optional LLM speech understanding                      |
| `STT_PROVIDER=sarvam`, `SARVAM_API_KEY`                            | Optional server speech recognition (planned)           |
| `NEXT_PUBLIC_DEMO_MODE_ENABLED`                                    | Demo mode (default on)                                 |

Check what is active at any time: `GET /api/health` (it reports capabilities, never secret values).

## Manual setup (owner actions)

These steps need your own accounts. They are all free tier, and no payment is needed.

### 1. Create a Supabase project

1. Create a free project at https://supabase.com. A region close to your users (for example
   Mumbai) is recommended.
2. **Apply the database schema.** Use one of these options:
   - **SQL editor:** open _SQL Editor → New query_, paste the full contents of
     `supabase/migrations/20261130000000_init.sql` and run it once.
   - **Supabase CLI:** run `npx supabase login`, then `npx supabase link --project-ref <ref>`, then
     `npx supabase db push`.
3. Under _Project Settings → API Keys_, copy these into `.env.local`:
   - the project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - the **publishable** key (or legacy anon key) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - the **secret** key (or legacy service_role key) → `SUPABASE_SECRET_KEY`. Keep this private;
     never prefix it with `NEXT_PUBLIC_`.
4. Restart `npm run dev`. The setup status panel should show Supabase as connected.

> Do **not** run anything from `supabase/tests/` against your project. Those files are test-only.

### 2. Authentication

In the Supabase dashboard, go to _Authentication_:

- **URL configuration:** set _Site URL_ to your app URL. Add redirect URLs:
  `http://localhost:3000/**` and your deployed URL followed by `/**`.
- **Email code sign-in:** BoloKhata asks for a 6-digit code. Supabase uses **two** email
  templates for this: _Confirm signup_ for someone's **first** sign-in, and _Magic Link_ after
  that. Add `{{ .Token }}` to **both**, otherwise first-time users receive a link instead of a code.
  Editing templates requires **custom SMTP** (_Authentication → Emails → SMTP Settings_). A personal
  Gmail account with an app password works for a demo: host `smtp.gmail.com`, port `465`, username
  and sender = your Gmail address, password = the app password. Without custom SMTP, emails contain
  a sign-in **link**; BoloKhata accepts that too, as long as the link is opened in the same browser.
- **If sign-in fails,** the login page now shows Supabase's own reason under the error message.
- **Google sign-in:**
  1. In Google Cloud Console, create an OAuth client (_APIs & Services → Credentials → OAuth client
     ID → Web application_).
  2. Add the authorised redirect URI that Supabase shows on its Google provider page
     (`https://<project-ref>.supabase.co/auth/v1/callback`).
  3. Paste the client ID and secret into _Authentication → Providers → Google_.
  4. While the Google app is in "Testing", add each person who should sign in as a test user.

### 2b. Apply new migrations

Each phase may add a migration in `supabase/migrations/`. Run each new file **once**, in
filename order, in the SQL editor (or `npx supabase db push`). Phase 1 added
`20261201000000_entry_history.sql`.

### 2c. Check real mode

1. `npm run dev`, open http://localhost:3000 and choose **Sign in karein**.
2. Sign in with Google or an email code; you land on `/app` with an empty ledger.
3. Tap **+**, record "Udhaar diya" of ₹500 to a new customer, confirm with **Haan, save karo**.
4. Record "Paise mile" ₹200 from the same customer → the balance shows ₹300 "Lena hai".
5. Open the payment in **Hisaab** → **Entry hatayein** → confirm → the balance returns to ₹500.
6. In Supabase _Table Editor → ledger_entries_ you should see three rows (gave, got, reversal).

### 3. Optional: an LLM for better understanding

The app works without one. To try an LLM, set `LLM_PROVIDER` (`anthropic` or `openai-compatible`),
`LLM_API_KEY`, `LLM_MODEL`, and, for `openai-compatible`, `LLM_BASE_URL`. These keys need API
credits from the provider. A consumer chat subscription usually does not include API credits.

### 4. Deploy (free, non-commercial)

1. Import the GitHub repository at https://vercel.com (Hobby plan).
2. Add the same environment variables in _Project → Settings → Environment Variables_, and set
   `NEXT_PUBLIC_SITE_URL` to the deployed URL.
3. Add the deployed URL to Supabase's redirect URLs.

## Free-tier limitations

- **Supabase Free:**
  - pauses after about a week of inactivity (restore it from the dashboard);
  - no automatic backups;
  - 500 MB database.
- **Vercel Hobby:** non-commercial use only.
- **Browser speech recognition:**
  - works best in Chrome or Edge, including Android Chrome;
  - Safari on iOS is unreliable;
  - Firefox has none (typed input is offered instead);
  - Chrome sends audio to Google to transcribe it.
- **Hindi text-to-speech voices** depend on the device.

See [docs/ARCHITECTURE.md §13](docs/ARCHITECTURE.md#13-deployment-free-tier) for production requirements.

## Security model (short version)

- Every table has Row-Level Security; users can only see their own rows.
- Browsers can never write ledger entries or pending actions directly. All money changes go
  through a server-validated draft, then the user's confirmation, then one atomic, idempotent
  database transaction.
- Ledger entries can never be updated or deleted; mistakes are reversed with a new entry.
- Balances are always calculated from the ledger, never stored.

## Agent skill (`skills/bolokhata/`)

`skills/bolokhata/` is a **self-contained agent skill**: BoloKhata as a conversation with an AI agent, with no server or account. It contains:

- `SKILL.md`, the instructions for the agent;
- reference docs;
- one bundled script, `scripts/bolokhata.mjs` (Node.js 18+, no dependencies), which keeps a local ledger file using the same ledger engine and Hinglish parser as the app.

| Command                                                | What it does                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `npm run build:skill`                                  | Rebuild the bundle from `skill-src/cli.ts` (run after changing `src/lib/domain` or `src/lib/nlu`) |
| `npm run check:skill`                                  | Fail if the committed bundle is out of date (part of `npm run verify`)                            |
| `npm run package:skill`                                | Create `dist/bolokhata-skill.zip` for upload to a skills marketplace                              |
| `node skills/bolokhata/scripts/bolokhata.mjs selftest` | Check the skill works in the current environment                                                  |

The skill folder does not use anything outside itself at runtime. `tests/unit/skill-cli.test.ts` runs the bundled script end to end.

## Contributing / AI agents

Project rules and coding standards are in [CLAUDE.md](CLAUDE.md).
