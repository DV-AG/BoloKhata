# Example conversations

`$` lines are what you (the agent) run. Outputs are shortened.

## Credit with a due date, then a spoken correction

> **User:** Ramesh ko dhai hazaar udhaar diye, 7 din mein lautayega

```
$ node scripts/bolokhata.mjs say "Ramesh ko dhai hazaar udhaar diye, 7 din mein lautayega"
{"ok":true,"status":"awaiting_confirmation","action_id":"…","readback":"Ramesh Kumar ko ₹2,500 udhaar diye",
 "say":"Ramesh Kumar ko ₹2,500 udhaar diye (Tareekh: Aaj; Wapas kab tak: 7 Dec). Sahi hai? Haan ya nahi boliye."}
```

> **Agent:** Ramesh Kumar ko ₹2,500 udhaar diye, aaj ki tareekh, wapas 7 Dec tak. Sahi hai?
> _(Ramesh Kumar was given ₹2,500 on credit today, to be paid back by 7 Dec. Is that right?)_
>
> **User:** 2500 nahi 2000

```
$ node scripts/bolokhata.mjs say "2500 nahi 2000"
{"status":"awaiting_confirmation","readback":"Ramesh Kumar ko ₹2,000 udhaar diye","replaced_action_id":"…"}
```

> **Agent:** Theek hai: Ramesh Kumar ko ₹2,000 udhaar diye. Sahi hai?
> _(OK: Ramesh Kumar was given ₹2,000 on credit. Is that right?)_
>
> **User:** haan

```
$ node scripts/bolokhata.mjs confirm
{"status":"saved","entry_id":"…","say":"Save ho gaya."}
```

## Unclear direction

> **User:** Sunita 300

```
$ node scripts/bolokhata.mjs say "Sunita 300"
{"status":"needs_answer","question":"Aapne paise diye, ya aapko mile?",
 "options":[{"value":"gave","label":"Maine diye (udhaar) ₹300"},{"value":"got","label":"Mujhe mile ₹300"},{"value":"expense","label":"Kharcha"}]}
```

The question asks whether the user gave the money or received it.

> **Agent:** Aapne Sunita ko ₹300 diye, ya Sunita se mile?
> _(Did you give Sunita ₹300, or did you receive it from her?)_
>
> **User:** mile

```
$ node scripts/bolokhata.mjs say "mile"      # or: choose got
{"status":"awaiting_confirmation","readback":"Sunita Devi se ₹300 mile"}
```

## Questions

> **User:** Kisne kitna dena hai?
> _(Who owes how much?)_

```
$ node scripts/bolokhata.mjs summary
{"to_collect":"₹18,450","top_owing":[{"name":"Gupta Hardware","owes":"₹12,500"},…],"due_soon":[…]}
```

> **Agent:** Kul ₹18,450 lena hai. Sabse zyada: Gupta Hardware ₹12,500, Sunita Devi ₹3,000, Ramesh Kumar ₹2,300…
> _(₹18,450 to collect in total. The most: Gupta Hardware ₹12,500, Sunita Devi ₹3,000, Ramesh Kumar ₹2,300…)_

## WhatsApp reminder

> **User:** Ramesh ko reminder bhejo
> _(Send Ramesh a reminder.)_

```
$ node scripts/bolokhata.mjs whatsapp "Ramesh"
{"status":"link_ready","message":"Namaste Ramesh Kumar ji, … ₹2,300 baaki hai …","whatsapp_link":"https://wa.me/919876500011?text=…","sent":false}
```

> **Agent:** Yeh message taiyaar hai. Link kholkar WhatsApp mein Send dabaiye: <link>
> _(The message is ready. Open the link and press Send in WhatsApp: <link>)_
>
> Never say "reminder bhej diya" ("reminder sent").

## Undo

> **User:** galti ho gayi, pichhli entry hatao
> _(I made a mistake, remove the last entry.)_

```
$ node scripts/bolokhata.mjs say "pichhli entry hatao"
{"status":"awaiting_confirmation","readback":"Yeh entry hatani hai: Udhaar diya · Ramesh Kumar · ₹2,000 · Aaj"}
```

The read-back asks the user to confirm removing that ₹2,000 credit entry for Ramesh Kumar. After a "haan", run `confirm`. The original stays in history, marked as reversed.
