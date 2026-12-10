# How the ledger stays accurate

The script uses the same ledger engine as the BoloKhata app, and the same rules are covered by that app's tests.

## Rules

- **Exact money.** Every amount is an integer number of paise (₹1 = 100 paise). Each entry is between 1 paise and ₹1,00,00,000 (one crore). There is no floating-point arithmetic.
- **Drafts first.**
  - Every money change starts as a _pending action_ (a draft).
  - The draft is validated when it is created, and again when it is confirmed, because something may have changed in between.
  - A draft expires after 10 minutes.
  - Confirming twice saves once (it is idempotent).
- **Append-only history.** Entries are never edited or deleted:
  - a mistake is undone with a **reversal** entry that points at the original;
  - a **correction** is a reversal plus a replacement, saved together;
  - an entry can be reversed only once, and a reversal cannot be reversed.
- **Derived balances.**
  - Balance = credit given − payments received, counting only entries that are not reversed.
  - A positive balance means the customer owes the user. A negative balance is an advance.
  - Nothing is stored as a running total, so balances can't drift.
- **Derived reminder states.**
  - A due date shows as `overdue`, `due_today` or `upcoming` from the current balance and today's date.
  - Partial payments reduce the outstanding amount automatically.
  - Full payment marks the reminder `settled`, and a reversed payment re-opens it.
- **Safety checks.**
  - Entry dates must be from the last 366 days up to today.
  - Due dates must be from today up to 366 days ahead.
  - Notes are limited to 280 characters, and customer names to 80.
  - The customer must exist and must not be archived.
  - Unknown fields are rejected.

## Warnings shown before confirmation

- Amounts of ₹50,000 or more.
- A payment larger than the customer's outstanding balance.
- The same customer, amount and type recorded within the last 10 minutes (a likely duplicate). This applies to entries made through `say`.

## The data file

- **Location:** `--data <path>`, otherwise `$BOLOKHATA_DATA`, otherwise `./bolokhata-data/ledger.json`.
- **Contents:** one JSON object, `{format: "bolokhata-skill-ledger", version: 1, profile, state, conversation}`.
  - `profile`: business name, owner name, UPI ID and language.
  - `state`: customers, entries, reminders and drafts.
  - `conversation`: the open draft or question.
- **Loading:** the file is validated every time it is loaded. A damaged file is never overwritten; the command stops with `corrupt_ledger`.
- **Writing:** each write goes to a temporary file and is then renamed into place. The previous version is kept as `<file>.bak`.
- **Backup and export:** `export --csv --out khata.csv` (spreadsheet-safe), or copy `ledger.json`.
- **Privacy:** the file contains customer names and phone numbers. It stays wherever the user keeps it, and the skill never uploads it.

## Out of scope

- Money the user owes suppliers (payables).
- Multiple users or devices sharing one ledger.
- Sending WhatsApp messages automatically. The user always presses Send.
- GST or tax reports.
