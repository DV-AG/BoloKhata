/**
 * Golden utterances for the rule-based parser. Reference date: Monday 2026-11-30 (IST).
 * Written by the developers to cover Hinglish, Devanagari (as Chrome hi-IN
 * returns it) and English phrasings. This is a regression set, NOT a measure
 * of real-world accuracy: real recordings are evaluated in Phase 4.
 *
 * Fields: intent, amount (rupees), party (expected mention, case-insensitive),
 * entry / due (ISO dates), cat, mode, kal (ambiguous date expected).
 */
import type { ExpenseCategory, PaymentMode } from "@/lib/domain/types";
import type { NluIntent } from "@/lib/nlu/types";

export interface Expect {
  intent: NluIntent;
  amount?: number | null;
  party?: string | null;
  entry?: string;
  due?: string;
  cat?: ExpenseCategory | null;
  mode?: PaymentMode | null;
  kal?: boolean;
  correction?: boolean;
  amountAmbiguous?: boolean;
}

export const TODAY = "2026-11-30";

export const HAND_WRITTEN: [string, Expect][] = [
  // ---------------- credit given (udhaar)
  ["Ramesh ko 500 rupaye udhaar diye", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Ramesh ko paanch sau diye", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["रमेश को 500 रुपये दिए", { intent: "record_gave", amount: 500, party: "रमेश" }],
  ["Ramesh 500 ka saman le gaya", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Sunita ne 800 ka rashan udhaar liya", { intent: "record_gave", amount: 800, party: "Sunita" }],
  ["Gupta ji ke naam 1200 likh do", { intent: "record_gave", amount: 1200, party: "Gupta ji" }],
  ["Ramesh ke khate mein 300 likho", { intent: "record_gave", amount: 300, party: "Ramesh" }],
  ["Gave Ramesh 500", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Gave 500 to Ramesh on credit", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Ramesh owes me 450", { intent: "record_gave", amount: 450, party: "Ramesh" }],
  [
    "Irfan ko 2000 udhaar diye 10 din mein lautayega",
    { intent: "record_gave", amount: 2000, party: "Irfan", due: "2026-12-10" },
  ],
  [
    "Pooja ko 700 diye, agle hafte tak degi",
    { intent: "record_gave", amount: 700, party: "Pooja", due: "2026-12-07" },
  ],
  [
    "Anil ko 650 udhaar diye 15 tareekh tak",
    { intent: "record_gave", amount: 650, party: "Anil", due: "2026-12-15" },
  ],
  [
    "Ramesh ko kal 500 diye",
    { intent: "record_gave", amount: 500, party: "Ramesh", entry: "2026-11-29" },
  ],
  [
    "Ramesh ko parso 300 udhaar diye",
    { intent: "record_gave", amount: 300, party: "Ramesh", entry: "2026-11-28" },
  ],
  [
    "Ramesh ko 3 din pehle 400 diye",
    { intent: "record_gave", amount: 400, party: "Ramesh", entry: "2026-11-27" },
  ],
  [
    "Mohan bhaiya ko dedh hazaar udhaar",
    { intent: "record_gave", amount: 1500, party: "Mohan bhaiya" },
  ],
  [
    "Kamla aunty ko 250 ka saman diya",
    { intent: "record_gave", amount: 250, party: "Kamla aunty" },
  ],
  [
    "Suresh ko 5 hazaar diye 5 december tak wapas karega",
    { intent: "record_gave", amount: 5000, party: "Suresh", due: "2026-12-05" },
  ],
  ["रमेश को ढाई हज़ार उधार दिए", { intent: "record_gave", amount: 2500, party: "रमेश" }],
  ["सुनीता 300 का सामान ले गई", { intent: "record_gave", amount: 300, party: "सुनीता" }],
  [
    "Ramesh ne 1000 ka maal liya udhaar pe",
    { intent: "record_gave", amount: 1000, party: "Ramesh" },
  ],
  [
    "aaj Raju ko 200 udhaar diye",
    { intent: "record_gave", amount: 200, party: "Raju", entry: TODAY },
  ],
  ["Ramesh ko 200 ki chai di", { intent: "record_gave", amount: 200, party: "Ramesh" }],
  ["Raju ko 200 ki chai udhaar", { intent: "record_gave", amount: 200, party: "Raju" }],
  ["Rakesh ko 1000 rupay ka udhaar", { intent: "record_gave", amount: 1000, party: "Rakesh" }],
  ["Rakesh ka 1000 udhaar", { intent: "record_gave", amount: 1000, party: "Rakesh" }],
  ["I gave Ramesh 300", { intent: "record_gave", amount: 300, party: "Ramesh" }],
  ["Ramesh took goods worth 1200", { intent: "record_gave", amount: 1200, party: "Ramesh" }],
  ["Add 500 to Ramesh's account", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Ramesh ko 500 de do", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["गुप्ता जी के नाम 1200 लिख दो", { intent: "record_gave", amount: 1200, party: "गुप्ता जी" }],
  ["Ramesh Kumar ko 300 diye", { intent: "record_gave", amount: 300, party: "Ramesh Kumar" }],
  [
    "Ramesh ko somvar ko 500 diye",
    { intent: "record_gave", amount: 500, party: "Ramesh", entry: "2026-11-23" },
  ],
  [
    "Sunita ko 300 udhaar diye shukravar tak degi",
    { intent: "record_gave", amount: 300, party: "Sunita", due: "2026-12-04" },
  ],
  [
    "Ramesh ko 500 diye 25 november ko",
    { intent: "record_gave", amount: 500, party: "Ramesh", entry: "2026-11-25" },
  ],
  ["Ramesh ko five hundred rupees diye", { intent: "record_gave", amount: 500, party: "Ramesh" }],
  ["Gave Irfan 1.5k", { intent: "record_gave", amount: 1500, party: "Irfan" }],
  ["Ramesh ko 2.5 lakh udhaar", { intent: "record_gave", amount: 250000, party: "Ramesh" }],
  ["Ramesh ko ₹2,500 diye", { intent: "record_gave", amount: 2500, party: "Ramesh" }],
  ["Ramesh ko Rs 999.50 diye", { intent: "record_gave", amount: 999.5, party: "Ramesh" }],

  // ---------------- payment received
  ["Ramesh se 500 mile", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Ramesh ne 500 diye", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Ramesh ne 500 wapas kiye", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Ramesh ne 500 jama kiye", { intent: "record_got", amount: 500, party: "Ramesh" }],
  [
    "Sunita se 2000 cash mile",
    { intent: "record_got", amount: 2000, party: "Sunita", mode: "cash" },
  ],
  [
    "Gupta ji ne 1200 UPI se bheje",
    { intent: "record_got", amount: 1200, party: "Gupta ji", mode: "upi" },
  ],
  ["Ramesh paid 500", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Received 750 from Sunita", { intent: "record_got", amount: 750, party: "Sunita" }],
  [
    "Got 300 from Irfan via GPay",
    { intent: "record_got", amount: 300, party: "Irfan", mode: "upi" },
  ],
  ["Irfan ka payment aa gaya 1200", { intent: "record_got", amount: 1200, party: "Irfan" }],
  ["रमेश से पाँच सौ मिले", { intent: "record_got", amount: 500, party: "रमेश" }],
  ["सुनीता ने 2000 लौटाए", { intent: "record_got", amount: 2000, party: "सुनीता" }],
  ["इरफ़ान ने बारह सौ जमा किए", { intent: "record_got", amount: 1200, party: "इरफ़ान" }],
  [
    "Ramesh ne kal 500 diye",
    { intent: "record_got", amount: 500, party: "Ramesh", entry: "2026-11-29" },
  ],
  ["Pooja ne 500 advance diye", { intent: "record_got", amount: 500, party: "Pooja" }],
  ["Ramesh se 200 liye", { intent: "record_got", amount: 200, party: "Ramesh" }],
  ["Ramesh ne poore 2300 chuka diye", { intent: "record_got", amount: 2300, party: "Ramesh" }],
  ["Anil ne 650 bhar diye", { intent: "record_got", amount: 650, party: "Anil" }],
  ["Sunita ka 1000 aaya", { intent: "record_got", amount: 1000, party: "Sunita" }],
  [
    "Mohan bhai se 1500 ka payment mila",
    { intent: "record_got", amount: 1500, party: "Mohan bhai" },
  ],
  ["Ramesh ne 500 de diye", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Ramesh se 500 aa gaye", { intent: "record_got", amount: 500, party: "Ramesh" }],
  ["Ramesh ka payment 500 aaya", { intent: "record_got", amount: 500, party: "Ramesh" }],
  [
    "500 Ramesh se UPI pe aaye",
    { intent: "record_got", amount: 500, party: "Ramesh", mode: "upi" },
  ],
  ["Ramesh ne GPay kiya 500", { intent: "record_got", amount: 500, party: "Ramesh", mode: "upi" }],
  ["Sunita ki taraf se 500 mile", { intent: "record_got", amount: 500, party: "Sunita" }],
  [
    "Ramesh paid me 500 in cash",
    { intent: "record_got", amount: 500, party: "Ramesh", mode: "cash" },
  ],
  ["Sunita returned 400", { intent: "record_got", amount: 400, party: "Sunita" }],
  [
    "received two thousand five hundred from Sunita",
    { intent: "record_got", amount: 2500, party: "Sunita" },
  ],
  ["Sunita se 1,00,000 mile", { intent: "record_got", amount: 100000, party: "Sunita" }],
  ["मोहम्मद इरफ़ान से 1200 मिले", { intent: "record_got", amount: 1200, party: "मोहम्मद इरफ़ान" }],
  [
    "Ramesh ne 5 tareekh ko 500 diye",
    { intent: "record_got", amount: 500, party: "Ramesh", entry: "2026-11-05" },
  ],

  // ---------------- expenses
  ["auto ka kharcha 250", { intent: "record_expense", amount: 250, cat: "transport", party: null }],
  ["250 rupaye auto mein diye", { intent: "record_expense", amount: 250, cat: "transport" }],
  ["bijli ka bill 1340 bhara", { intent: "record_expense", amount: 1340, cat: "electricity" }],
  ["dukaan ka kiraya 8000 diya", { intent: "record_expense", amount: 8000, cat: "rent" }],
  ["chai pani 120", { intent: "record_expense", amount: 120, cat: "food" }],
  ["Raju ko tankhwah 5000 di", { intent: "record_expense", amount: 5000, cat: "salary" }],
  ["15000 ka maal kharida", { intent: "record_expense", amount: 15000, cat: "stock" }],
  ["spent 300 on petrol", { intent: "record_expense", amount: 300, cat: "transport" }],
  ["kharcha 500", { intent: "record_expense", amount: 500, cat: null }],
  ["बिजली का बिल 1340", { intent: "record_expense", amount: 1340, cat: "electricity" }],
  ["चाय नाश्ता 80 रुपये", { intent: "record_expense", amount: 80, cat: "food" }],
  ["mistri ko 600 diye", { intent: "record_expense", amount: 600, cat: "repairs" }],
  ["tempo bhada 450", { intent: "record_expense", amount: 450, cat: "transport" }],
  [
    "light bill 900 cash",
    { intent: "record_expense", amount: 900, cat: "electricity", mode: "cash" },
  ],
  ["kiraya 8000", { intent: "record_expense", amount: 8000, cat: "rent" }],
  ["Paid 120 for tea", { intent: "record_expense", amount: 120, cat: "food" }],
  [
    "Spent 1340 on electricity bill",
    { intent: "record_expense", amount: 1340, cat: "electricity" },
  ],
  ["dukaan ka bhada 6000", { intent: "record_expense", amount: 6000, cat: "rent" }],

  // ---------------- due dates (promises to pay)
  [
    "Ramesh 15 tareekh tak dega",
    { intent: "set_due_date", party: "Ramesh", due: "2026-12-15", amount: null },
  ],
  ["Sunita agle hafte paise degi", { intent: "set_due_date", party: "Sunita", due: "2026-12-07" }],
  ["Irfan kal dega", { intent: "set_due_date", party: "Irfan", due: "2026-12-01" }],
  [
    "Gupta ji 10 din mein payment karenge",
    { intent: "set_due_date", party: "Gupta ji", due: "2026-12-10" },
  ],
  [
    "Irfan 20 december tak 1200 dega",
    { intent: "set_due_date", party: "Irfan", due: "2026-12-20" },
  ],

  // ---------------- undo / reverse
  ["pichhli entry hatao", { intent: "reverse_last" }],
  ["last entry cancel karo", { intent: "reverse_last" }],
  ["पिछली एंट्री हटाओ", { intent: "reverse_last" }],
  ["undo last entry", { intent: "reverse_last" }],

  // ---------------- confirm / deny
  ["haan", { intent: "confirm" }],
  ["हाँ", { intent: "confirm" }],
  ["haan ji theek hai", { intent: "confirm" }],
  ["yes", { intent: "confirm" }],
  ["sahi hai", { intent: "confirm" }],
  ["bilkul", { intent: "confirm" }],
  ["ok save karo", { intent: "confirm" }],
  ["हाँ जी", { intent: "confirm" }],
  ["nahi", { intent: "deny" }],
  ["नहीं", { intent: "deny" }],
  ["galat hai", { intent: "deny" }],
  ["cancel", { intent: "deny" }],
  ["no", { intent: "deny" }],
  ["rehne do", { intent: "deny" }],

  // ---------------- corrections, queries, ambiguity, out of scope
  ["500 nahi 600", { intent: "record_unclear", amount: 600, correction: true }],
  ["Ramesh ka kitna baaki hai", { intent: "query" }],
  ["aaj kitna aaya", { intent: "query" }],
  ["how much does Sunita owe", { intent: "query" }],
  ["Ramesh 500", { intent: "record_unclear", amount: 500, party: "Ramesh" }],
  ["Ramesh ko kal 500", { intent: "record_unclear", amount: 500, party: "Ramesh", kal: true }],
  ["maine Ramesh se 5000 udhaar liya", { intent: "payable" }],
  [
    "Raju ko 200 aur Ramesh ko 300 diye",
    { intent: "record_gave", amount: null, amountAmbiguous: true },
  ],
  ["help", { intent: "help" }],
];

/** Amount phrasings combined with sentence templates. */
export const AMOUNTS: [number, string, string | null][] = [
  [150, "dedh sau", "डेढ़ सौ"],
  [2500, "dhai hazaar", "ढाई हज़ार"],
  [350, "saade teen sau", "साढ़े तीन सौ"],
  [225000, "sava do lakh", "सवा दो लाख"],
  [4750, "paune paanch hazaar", "पौने पाँच हज़ार"],
  [2500, "do hazaar paanch sau", "दो हज़ार पाँच सौ"],
  [550, "paanch sau pachas", "पाँच सौ पचास"],
  [1200, "barah sau", "बारह सौ"],
  [120000, "ek lakh bees hazaar", "एक लाख बीस हज़ार"],
  [75, "pachattar", "पचहत्तर"],
  [125, "sava sau", "सवा सौ"],
  [700, "saat sau", "सात सौ"],
  [1500, "1.5k", null],
  [250000, "2,50,000", null],
  [3000, "teen hazaar", "तीन हज़ार"],
];

export function generatedCases(): [string, Expect][] {
  const out: [string, Expect][] = [];
  for (const [rupees, latin, deva] of AMOUNTS) {
    out.push([
      `Ramesh ko ${latin} rupaye udhaar diye`,
      { intent: "record_gave", amount: rupees, party: "Ramesh" },
    ]);
    out.push([
      `Sunita se ${latin} mile`,
      { intent: "record_got", amount: rupees, party: "Sunita" },
    ]);
    if (deva) {
      out.push([
        `रमेश को ${deva} रुपये उधार दिए`,
        { intent: "record_gave", amount: rupees, party: "रमेश" },
      ]);
      out.push([`सुनीता से ${deva} मिले`, { intent: "record_got", amount: rupees, party: "सुनीता" }]);
    }
  }
  return out;
}
