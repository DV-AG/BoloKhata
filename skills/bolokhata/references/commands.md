# Command reference

```bash
node scripts/bolokhata.mjs <command> [arguments] [flags]
```

**Global flags**

- `--data <path>`: the ledger file. If not given, the script uses `$BOLOKHATA_DATA`, then `./bolokhata-data/ledger.json`.
- `--lang hinglish|hi|en`: the language of `say`, `readback` and labels. The default is the ledger's language.
- `--today YYYY-MM-DD`: pretend today is this date. For testing only.

**Output.** Every call prints one JSON object. On success it is `{"ok": true, ...}`. On failure it is `{"ok": false, "error": {"code", "message", ...}}` and the exit code is 1. Amounts appear both as integer paise (`*_paise`) and as formatted rupees such as `"₹2,500"`. Show the formatted value to users.

## Setup

| Command                                                                                 | Effect                                                                                                                                                                       |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init [--business NAME] [--owner NAME] [--upi name@bank] [--lang L] [--demo] [--force]` | Creates the ledger. `--demo` loads sample customers and entries. `--force` replaces an existing ledger, keeping the old one as `<file>.bak`; use it only with the user's OK. |
| `selftest`                                                                              | Checks the parser and ledger rules in this environment, then prints `passed`, `checks` and `failures`.                                                                       |
| `version`, `help`                                                                       |                                                                                                                                                                              |

## Conversation (natural language)

| Command          | Effect                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `say "<text>"`   | Interprets the user's words against the ledger. It returns one of the statuses below, and may create a draft. |
| `choose <value>` | Answers the open question with one of its `options[].value`.                                                  |
| `parse "<text>"` | Shows how the text would be understood. Read-only, for debugging.                                             |

**`say` / `choose` outputs**

- `status: "awaiting_confirmation"`: the draft is ready to confirm. Fields:
  - `action_id`, `intent`, `readback`;
  - `details[] {label, value}`, `warnings[]`;
  - `expires_at` (drafts expire after 10 minutes), `replaced_action_id`;
  - `say`, `next`.
- `status: "needs_answer"`: a follow-up question is open. Fields:
  - `question`;
  - `slot`: `direction`, `amount`, `party`, `category` or `date`;
  - `options[] {value, label}`, `say`.
- `status: "info"`: a message only (`say`, `suggest_form`).
- `status: "saved"` or `"cancelled"`: the result of a "haan" or "nahi" passed through `say`.
- `understood`: the raw interpretation (intent, amount, mention, dates, category, mode). Included for transparency.

**Intents the parser recognises**

| Intent             | Meaning                       | Example                                                                        |
| ------------------ | ----------------------------- | ------------------------------------------------------------------------------ |
| `record_gave`      | Credit given                  | "Ramesh ko 500 udhaar diye"                                                    |
| `record_got`       | Payment received              | "Ramesh ne 500 diye", "Sunita se 300 mile"                                     |
| `record_expense`   | Business expense              | "auto ka kharcha 250"                                                          |
| `record_unclear`   | Direction unclear, so it asks | "Ramesh 500"                                                                   |
| `set_due_date`     | A payment promise             | "Irfan 15 tareekh tak dega"                                                    |
| `reverse_last`     | Remove the last entry         | "pichhli entry hatao"                                                          |
| `confirm` / `deny` | Yes / no                      | "haan", "nahi"                                                                 |
| `query`            | A question                    | "kitna baaki hai". Answer it with `balance`, `summary` or `reminders` instead. |
| `payable`          | The user borrowed money       | Out of scope: this skill tracks money customers owe the user.                  |
| `help`, `unknown`  |                               |                                                                                |

## Drafts (money changes)

| Command                                                                                                                           | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `propose gave\|got\|expense --amount "<words or digits>" ...`                                                                     | Creates a draft. Use `--customer NAME` or `--new-customer NAME` (not for expenses). Optional flags: `--date` (entry date: ISO date, "aaj", "kal", "3 din pehle", "5 tareekh"), `--due` (`gave` only: "15 tareekh", "7 din mein", "agle hafte", or an ISO date), `--category` (expenses: `stock`, `rent`, `salary`, `transport`, `electricity`, `food`, `repairs` or `other`), `--mode` (`cash`, `upi`, `bank` or `other`; not for `gave`), `--note`. |
| `reverse <entry-id\|last> [--reason TEXT]`                                                                                        | Draft to remove an entry. A reversal entry is added; the original stays in history, marked as reversed.                                                                                                                                                                                                                                                                                                                                              |
| `correct <entry-id\|last> [--amount] [--customer] [--kind gave\|got\|expense] [--date] [--category] [--mode] [--note] [--reason]` | Draft to replace an entry: a reversal and a new entry, committed together.                                                                                                                                                                                                                                                                                                                                                                           |
| `due "<customer>" "<date>"`                                                                                                       | Draft to set (or replace) the customer's payment due date.                                                                                                                                                                                                                                                                                                                                                                                           |
| `confirm [action-id]`                                                                                                             | Saves the draft. With no id, the open draft is used. Idempotent: confirming twice saves once (`already_saved: true`). An expired draft returns `status: "expired"`.                                                                                                                                                                                                                                                                                  |
| `cancel [action-id]`                                                                                                              | Discards the draft.                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Every draft is validated again when it is created and again when it is confirmed. It is rejected if:

- the amount is not an integer number of paise between ₹0.01 and ₹1 crore;
- the entry date is in the future or more than 366 days ago, or the due date is in the past or more than 366 days ahead;
- the customer is unknown or archived;
- an entry would be reversed twice, or a reversal itself reversed;
- the payload has unknown fields.

## Reading

| Command                                                                       | Output                                                                                                                                             |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `balance`                                                                     | Total to collect, the number of customers owing, and advances.                                                                                     |
| `balance "<customer>"`                                                        | One customer: `balance`, `status` (`owes_you`, `advance` or `settled`), due date, last 10 entries.                                                 |
| `summary`                                                                     | Totals to collect; today's and this month's received, credit and expenses; top 5 owing; payments due within 7 days; recent entries.                |
| `customers [--archived]`                                                      | All customers with balances.                                                                                                                       |
| `history [--customer NAME] [--kind gave\|got\|expense\|reversal] [--limit N]` | Entries, newest first. Each has `id`, `kind`, `customer`, `amount`, `date`, `reversed`, `summary`.                                                 |
| `reminders`                                                                   | Customers with an open due date who still owe money. `state` is `overdue`, `due_today` or `upcoming`. Fully paid customers drop off automatically. |
| `whatsapp "<customer>"`                                                       | `message`, `whatsapp_link`, `upi_link`, `sent: false`.                                                                                             |
| `export [--csv] [--out FILE]`                                                 | All entries, oldest first, as JSON or CSV. Cells are quoted and formula-safe.                                                                      |

## Customers (saved immediately, no draft)

| Command                                                                                | Effect                                                                                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `customer-add "<name>" [--phone N] [--notes T]`                                        | Indian 10-digit numbers are stored as `+91…`.                                                                      |
| `customer-edit "<name\|id>" [--name] [--phone N] [--notes T] [--archive\|--unarchive]` | Archiving someone who still owes money returns a `warning`. Pass a bare `--phone` (no value) to remove the number. |
