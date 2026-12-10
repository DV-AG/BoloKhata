# Understanding Hinglish ledger talk

`say` and `--amount` handle all of this deterministically. This guide helps you understand the user, and fill `propose` flags correctly, when you extract details yourself.

## Who owes whom (direction)

| The user says                                                                 | Meaning                           | Entry                    |
| ----------------------------------------------------------------------------- | --------------------------------- | ------------------------ |
| "Ramesh **ko** 500 **diye**" / "udhaar diya" / "Ramesh ke naam likh do"       | The user gave credit or goods     | `gave`                   |
| "Ramesh 500 ka saman **le gaya**" / "Ramesh ne udhaar liya"                   | The customer took goods on credit | `gave`                   |
| "Ramesh **ne** 500 **diye**" / "wapas kiye" / "jama kiye" / "chuka diye"      | The customer paid the user        | `got`                    |
| "Ramesh **se** 500 **mile**" / "aaye" / "payment aa gaya" / "UPI se bheje"    | Money received                    | `got`                    |
| "kiraya diya", "auto ka kharcha", "bijli ka bill bhara", "mistri ko 600 diye" | A business cost                   | `expense`                |
| "Ramesh 15 tareekh tak dega"                                                  | A promise to pay by a date        | due date, not an entry   |
| "maine Ramesh se udhaar liya"                                                 | The user borrowed money           | not supported (payables) |

Note the postposition: **ko + diye** means credit given, but **ne + diye** means payment received. If the direction is unclear ("Ramesh 500"), ask: "Aapne diye, ya aapko mile?" ("Did you give it, or did you get it?")

A customer can also be credited with tea or snacks: "Ramesh ko 200 ki chai di" is credit to Ramesh (`gave`), not an expense. Paying staff or repairmen ("Raju ko tankhwah di", "mistri ko diye") is an expense.

## Indian numbers

| Words                                                  | Value                                                                                   |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| sau / so · hazaar / hajar · lakh / lac · crore / karod | ×100 · ×1,000 · ×1,00,000 · ×1,00,00,000                                                |
| dedh · dhai / adhai · aadha                            | 1.5 · 2.5 · 0.5 (dedh sau = 150, dhai hazaar = 2,500)                                   |
| sava (+¼) · saade (+½) · paune (−¼)                    | sava sau = 125, saade teen sau = 350, paune paanch hazaar = 4,750                       |
| Combined                                               | do hazaar paanch sau = 2,500 · ek lakh bees hazaar = 1,20,000 · paanch sau pachas = 550 |
| Digits                                                 | 2500 · 2,500 · 2,50,000 (Indian grouping) · ₹999.50 · 1.5k · Devanagari digits २५००     |

The Hindi words for 1 to 99 (ek, do, teen … pachattar … ninyanve) are recognised in both Latin and Devanagari script.

"500 nahi 600" means a correction: the amount is 600.

## Dates (India time)

| Phrase                                                     | Means                                                                                                                        |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| aaj / today                                                | Today                                                                                                                        |
| **kal**                                                    | **Yesterday or tomorrow.** Read the tense: "kal diye" (past) is yesterday; "kal dega" (future) is tomorrow. If unclear, ask. |
| parso                                                      | 2 days ago or 2 days ahead, by tense                                                                                         |
| "3 din pehle"                                              | 3 days ago                                                                                                                   |
| "7 din mein", "ek hafte mein", "agle hafte", "agle mahine" | A due date 7, 7, 7 or 30 days ahead                                                                                          |
| "15 tareekh tak", "15 december tak"                        | The next 15th / 15 December                                                                                                  |
| "5 tareekh ko diye"                                        | The most recent 5th                                                                                                          |
| somvar … ravivar (Monday … Sunday)                         | The previous one for past events, the next one with "tak" or future tense                                                    |

## Names

- Customers are matched across scripts ("रमेश" matches "Ramesh Kumar") and ignoring honorifics (ji, bhai, bhaiya, didi, aunty, sahab, seth…).
- A first name alone matches if it is unique. If two customers share it, the script asks which one.

## Payment modes and categories

- Modes: UPI (GPay, PhonePe, Paytm, scan, online), cash (nakad), bank (NEFT, IMPS, cheque).
- Categories:
  - stock: maal kharida, wholesale;
  - rent: kiraya, dukaan ka bhada;
  - salary: tankhwah, majdoori;
  - transport: auto, petrol, tempo, gaadi bhada;
  - electricity: bijli, light bill;
  - food: chai, nashta, khana;
  - repairs: marammat, mistri;
  - other.
