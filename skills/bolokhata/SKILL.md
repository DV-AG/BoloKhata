---
name: bolokhata
description: Voice-friendly customer ledger (khata) for Indian shopkeepers and small businesses, in Hinglish, Hindi or English. Use when the user talks about udhaar or credit given to customers, payments received, business expenses, who owes how much, payment due dates, or sending WhatsApp payment reminders - for example "Ramesh ko dhai hazaar udhaar diye", "सुनीता से 500 मिले", "auto ka kharcha 250", "kisne kitna dena hai?". Keeps an accurate local ledger with read-back confirmation before every change.
---

# BoloKhata: khata through conversation

BoloKhata keeps a small business's customer ledger ("khata"). It records credit given (udhaar), full or partial payments received, and expenses. It works out balances, tracks due dates and prepares WhatsApp reminder messages. The user speaks naturally, in Hinglish, Hindi (Devanagari) or English, and every change is **read back and confirmed** before it is saved.

All work is done by one bundled script that stores the ledger in a local JSON file. It needs no account, server or API key.

```bash
node scripts/bolokhata.mjs <command> [args] [--data <ledger.json>]
```

`scripts/bolokhata.mjs` is relative to this skill's folder; use the absolute path where needed. Every command prints exactly one JSON object with `"ok": true|false`. Requires **Node.js 18 or newer**.

## Golden rules (never break these)

1. **Never do money arithmetic yourself.** Amounts, balances and totals come only from the script's output. Do not add up entries or convert number words yourself; pass the user's own words to the script (`--amount "dhai hazaar"`).
2. **Nothing is saved without a clear yes.**
   - A command that changes money returns `"status": "awaiting_confirmation"` and a `readback`.
   - Show the read-back to the user in their language.
   - Run `confirm` **only** after the user clearly agrees ("haan", "yes", "sahi hai", "theek hai").
   - If they say no, run `cancel`. If they correct something ("500 nahi 600"), pass it to `say`.
3. **Never edit or delete the ledger file by hand.** Mistakes are fixed with `reverse` or `correct`. Both create a visible reversal and also need confirmation.
4. **If something is unclear, ask; don't guess.** When the script returns `"status": "needs_answer"`, ask its `question` and offer its `options`. If a customer name matches several people (`ambiguous_customer`), ask which one.
5. **Never create a customer by accident.** Use `--new-customer` only when the user confirms that it is a new person.
6. **A WhatsApp link is not a sent message.** `whatsapp` only prepares a link. Never say a reminder "was sent".
7. **Finish one draft before starting another.** If a draft is awaiting confirmation and the user starts a new entry, first ask them to confirm or cancel the open one. A new sentence passed to `say` is treated as a correction of the open draft; the output then has `replaced_action_id`.
8. **Privacy:** the ledger holds the user's customers' names and phone numbers. Keep it local. Don't paste the file, or phone numbers, anywhere the user didn't ask for.

## First use

1. Run `node scripts/bolokhata.mjs selftest` and check that `"passed": true`.
2. Choose where the ledger lives.
   - **Default:** `./bolokhata-data/ledger.json` in the current folder.
   - **Elsewhere:** pass `--data <path>` on every call, or set `BOLOKHATA_DATA`.
   - Use one fixed path, and tell the user where their data is stored.
3. Ask the user for their business name, and optionally their UPI ID (it is used in reminders) and language (`hinglish` is the default, or `hi` or `en`). Then run:
   ```bash
   node scripts/bolokhata.mjs init --business "Sharma Kirana" --upi sharma@okaxis --lang hinglish
   ```
   To show a demo, run `init --demo` on a separate data path. It loads sample customers; tell the user it is sample data.

If a command returns `no_ledger`, run setup. Never run `init --force` without the user's explicit OK: it starts an empty ledger, keeping the old file only as `.bak`.

## Recording entries

### A. Pass the user's sentence (recommended)

```bash
node scripts/bolokhata.mjs say "Ramesh ko dhai hazaar udhaar diye, 7 din mein lautayega"
```

The script understands Hinglish, Hindi and English. That includes Indian number words (dedh sau = 150, dhai hazaar = 2,500, sava do lakh = 2,25,000), relative dates ("kal" is resolved from the verb tense, or it asks), customer names across scripts, expense categories and payment modes. Handle the `status`:

| `status`                | What you do                                                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `awaiting_confirmation` | Show `say` (or `readback` + `details` + `warnings`), then wait for the user. Yes → `confirm`. No → `cancel`. A correction → `say "<their words>"` again. |
| `needs_answer`          | Ask `question`. A spoken or typed reply → `say "<reply>"`. A picked option → `choose <option value>`.                                                    |
| `saved`                 | Tell the user it is saved (`say`).                                                                                                                       |
| `info`                  | Relay `say` (help text, "nothing to undo", out-of-scope messages). If `suggest_form` is true, switch to approach B and ask for each detail.              |

The user's reply to a read-back can itself go through `say`: "haan" confirms, "nahi" cancels, and "500 nahi 600" corrects. Running `confirm` / `cancel` directly is equally fine.

### B. Structured fields (when you have already understood the request)

```bash
node scripts/bolokhata.mjs propose gave    --customer "Ramesh" --amount "2500" [--due "15 tareekh"] [--date "kal"] [--note "cement"]
node scripts/bolokhata.mjs propose got     --customer "Sunita" --amount "paanch sau" [--mode upi]
node scripts/bolokhata.mjs propose expense --amount "250" --category transport
```

- `gave` = credit/goods given (the customer now owes). `got` = money received (full or partial). `expense` = a business cost.
- Categories: `stock rent salary transport electricity food repairs other`. Modes: `cash upi bank other`.
- `--amount` accepts digits or number words. The script parses it deterministically and refuses anything that isn't exactly one amount.
- An unknown customer gives `customer_not_found`. Confirm with the user, then use `--new-customer "Name"`.

Either way the result is a draft: follow rule 2.

## Answering questions

| The user asks                            | Run                                      |
| ---------------------------------------- | ---------------------------------------- |
| "Ramesh ka kitna baaki hai?"             | `balance Ramesh`                         |
| "Kul kitna lena hai?" (total to collect) | `balance`                                |
| "Aaj ka hisaab" / summary                | `summary`                                |
| "Kiska payment aana hai?" / due dates    | `reminders`                              |
| Customer list                            | `customers`                              |
| Recent entries                           | `history [--customer NAME] [--limit 20]` |

Reply with the figures from the output (`say` is ready-made text). Keep amounts exactly as printed, for example `₹2,300`.

## Corrections, undo and due dates

- Undo the last entry: `reverse last`, then confirm. Remove a specific entry: `reverse <entry-id>` (ids come from `history`).
- Fix an entry: `correct <entry-id|last> --amount "600"` (also `--customer`, `--kind`, `--date`, `--category`). This records a reversal and a replacement together, then needs confirmation.
- Set a deadline: `due "Ramesh" "15 tareekh"`, then confirm.
- Customers: `customer-add "Name" --phone 98765xxxxx`, or `customer-edit "Name" --phone ... | --archive`. Customer details are not money, so these save immediately.

## WhatsApp reminders

```bash
node scripts/bolokhata.mjs whatsapp "Ramesh"
```

This returns a polite `message` in the ledger's language, a `whatsapp_link` (`wa.me`, using the customer's number if saved) and a `upi_link` if a UPI ID was set up. Give the user the link to tap. They send it themselves; `"sent": false` always. If the customer owes nothing, the status is `nothing_due`.

## Language and tone

- Reply in the user's language and script. Use `--lang hinglish|hi|en` to get the script's `say` text in the matching language.
- Use plain words: "lena hai" / "to collect", "udhaar", "payment mila". Avoid accounting jargon.
- Keep replies short. A shopkeeper is usually mid-sale.

## Errors

The output is `{"ok": false, "error": {"code", "message", ...}}`. Common codes:

| Code                                      | Meaning / what to do                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `invalid_amount`                          | No single clear amount. Ask "Kitne rupaye?"                                          |
| `customer_not_found`                      | Check `customers`; ask whether this is a new customer, then use `--new-customer`.    |
| `ambiguous_customer`                      | Ask which of the listed `candidates`.                                                |
| `ambiguous_date`                          | "kal" could mean yesterday or tomorrow. Ask which.                                   |
| `invalid_date`                            | Dates must be from the last year up to today (due dates: today up to a year ahead).  |
| `already_reversed` / `not_reversible`     | The entry was already removed, or is itself a reversal.                              |
| `action_not_found` / `action_not_pending` | There is no open draft; start again.                                                 |
| `no_ledger` / `corrupt_ledger`            | Run setup. For a corrupt file, don't overwrite it: tell the user about `<file>.bak`. |

## References (read only when needed)

- `references/commands.md`: every command, flag and output field.
- `references/hinglish-guide.md`: number words, dates, direction words and phrasing examples.
- `references/ledger-rules.md`: how the ledger guarantees accuracy, the file format and backups.
- `references/examples.md`: complete example conversations.
