# BoloKhata skill

**Bolo, aur khata likh jaaye.** ("Speak, and the ledger writes itself.") This skill is a customer ledger (khata) for Indian shopkeepers, freelancers and small businesses that works through conversation with an AI agent, in Hinglish, Hindi or English.

> "Ramesh ko dhai hazaar udhaar diye, 7 din mein lautayega"
> → _Ramesh Kumar ko ₹2,500 udhaar diye (wapas 7 Dec tak). Sahi hai?_ → "haan" → saved.
>
> (Ramesh was given ₹2,500 on credit, to be paid back by 7 Dec. Is that right?)

## What it does

- Records credit given (udhaar), full and partial payments, and expenses. Every change is read back and needs a "yes".
- Understands Indian number words (dedh sau, dhai hazaar, sava do lakh), the two meanings of "kal" (yesterday or tomorrow), Devanagari text, honorifics and spoken corrections ("500 nahi 600").
- Asks instead of guessing: given or received, which customer, which "kal", which expense category.
- Answers "who owes how much", gives daily and monthly summaries, and tracks due dates (overdue, due today, upcoming).
- Prepares polite WhatsApp reminder messages, with a UPI payment link. The user presses Send themselves.
- Never edits history: mistakes are fixed with visible reversals. Balances are always calculated from the entries, never stored.
- Exports the ledger to CSV.

## Requirements

- An agent that can run shell commands, such as Claude Code, or Claude with code execution.
- **Node.js 18 or newer.**

There is no account, server, API key or network access. Everything runs locally from `scripts/bolokhata.mjs`, a single file with all its dependencies bundled.

## Install

- **Claude Code:** copy this folder to `~/.claude/skills/bolokhata/` (all projects) or `.claude/skills/bolokhata/` (one project).
- **Claude apps:** upload the zipped folder as a custom skill.
- **Check it works:** `node scripts/bolokhata.mjs selftest` should print `"passed": true`.

## Your data

- **Location:** `./bolokhata-data/ledger.json` by default. Use `--data` or `BOLOKHATA_DATA` to choose another place.
- **Backup:** the previous version is kept as `ledger.json.bak` after every change. `export --csv` produces a spreadsheet copy.
- **Privacy:** the file contains your customers' names and phone numbers, and stays on your machine.
- **Sessions that don't keep files** (some chat apps): download `ledger.json` at the end of a session, and give it back next time.

## Limitations

- Tracks money customers owe you (receivables), not money you owe suppliers.
- One ledger per file; no syncing between devices.
- WhatsApp messages are prepared, not sent automatically.
- The language rules were tested on a set of 181 sample sentences. Unusual phrasing may need a follow-up question.

## Files

| Path                     | Purpose                                                                |
| ------------------------ | ---------------------------------------------------------------------- |
| `SKILL.md`               | Instructions for the agent                                             |
| `scripts/bolokhata.mjs`  | The ledger engine and command-line tool (generated; do not edit)       |
| `references/`            | Command reference, Hinglish guide, ledger rules, example conversations |
| `THIRD_PARTY_NOTICES.md` | Licences of bundled open-source code                                   |

This skill is built from the BoloKhata app (github.com/DV-AG/BoloKhata) and shares its tested ledger engine and language parser.
