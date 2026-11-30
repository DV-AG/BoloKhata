# BoloKhata

**Bolo, aur khata likh jaaye.** _Speak, and your ledger writes itself._

BoloKhata is a voice-first, multilingual financial assistant for Indian shopkeepers, freelancers and
micro-business owners. You say _"Ramesh ko dhai hazaar udhaar diye"_ ("I gave Ramesh ₹2,500 on
credit") and BoloKhata reads it back. It records the entry only when you say _"haan"_ ("yes").

> **Project status: Phase 0 (foundation) complete.** The database integrity model, configuration,
> brand foundation and CI are built and tested. Customer screens, voice input, queries and
> reminders are **not built yet**. See [docs/ROADMAP.md](docs/ROADMAP.md) for exactly what works today.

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

Open http://localhost:3000. With no environment variables, the app runs with demo mode,
rule-based NLU and browser speech. In Phase 0 the page shows the brand foundation and a **setup
status** panel listing which integrations are configured.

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

### 2. Authentication (needed from Phase 1)

In the Supabase dashboard, go to _Authentication_:

- **URL configuration:** set _Site URL_ to your app URL. Add redirect URLs:
  `http://localhost:3000/**` and your deployed URL followed by `/**`.
- **Email OTP:** the _Email_ provider is enabled by default. To send a 6-digit code instead of a
  link, edit _Email Templates → Magic Link_ to include `{{ .Token }}`. ⚠️ Supabase's built-in email
  sender is for testing only. It is heavily rate-limited, and it may only deliver to your project
  team's addresses. Before outside evaluators can use email sign-in, configure custom SMTP under
  _Authentication → SMTP Settings_ (several email providers have free tiers), or ask them to use
  Google sign-in or demo mode.
- **Google sign-in:**
  1. In Google Cloud Console, create an OAuth client (_APIs & Services → Credentials → OAuth client
     ID → Web application_).
  2. Add the authorised redirect URI that Supabase shows on its Google provider page
     (`https://<project-ref>.supabase.co/auth/v1/callback`).
  3. Paste the client ID and secret into _Authentication → Providers → Google_.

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

## Contributing / AI agents

Project rules and coding standards are in [CLAUDE.md](CLAUDE.md).
