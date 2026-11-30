const { chromium } = require("playwright");
const B = "http://localhost:3123";
const shots = process.argv[2] || require("os").tmpdir();

// Fake Web Speech API: each start() consumes the next queued utterance.
const FAKE = () => {
  window.__speechQueue = [];
  window.__spoken = [];
  class FakeRecognition {
    constructor() {
      this.lang = "";
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
    }
    start() {
      window.__lastLang = this.lang;
      setTimeout(() => {
        const next = window.__speechQueue.shift();
        if (next === undefined) {
          this.onerror && this.onerror({ error: "no-speech" });
          this.onend && this.onend();
          return;
        }
        if (next === "!denied") {
          this.onerror && this.onerror({ error: "not-allowed" });
          this.onend && this.onend();
          return;
        }
        const mk = (t, fin) => {
          const r = [{ transcript: t, confidence: 0.9 }];
          r.isFinal = fin;
          return r;
        };
        this.onresult && this.onresult({ resultIndex: 0, results: [mk(next.slice(0, 6), false)] });
        setTimeout(() => {
          this.onresult && this.onresult({ resultIndex: 0, results: [mk(next, true)] });
          this.onend && this.onend();
        }, 120);
      }, 150);
    }
    stop() {
      this.onend && this.onend();
    }
    abort() {}
  }
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechRecognition = FakeRecognition;
  // Record speech output instead of playing it.
  const synth = {
    speaking: false,
    getVoices: () => [
      { lang: "hi-IN", name: "Google हिन्दी" },
      { lang: "en-IN", name: "Google English" },
    ],
    addEventListener() {},
    cancel() {},
    speak(u) {
      window.__spoken.push(u.text);
      setTimeout(() => u.onend && u.onend(), 30);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class {
    constructor(t) {
      this.text = t;
    }
  };
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(FAKE);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  const say = (...t) => page.evaluate((u) => window.__speechQueue.push(...u), t);
  const step = async (name, fn) => {
    try {
      await fn();
      console.log("ok -", name);
    } catch (e) {
      console.log("FAIL -", name, e.message.split("\n")[0]);
      await page.screenshot({
        path: `${shots}/vfail-${name.replace(/\W+/g, "_")}.png`,
        fullPage: true,
      });
      throw e;
    }
  };
  const sheet = () => page.locator("dialog[open]");
  const closeSheet = async () => {
    await sheet().getByRole("button", { name: "Band karein" }).first().click();
    await page.waitForTimeout(200);
  };

  await page.goto(`${B}/demo`);
  await page.getByText("₹18,450").first().waitFor();

  await step("speak credit, hear read-back, say haan, saved", async () => {
    await say("Ramesh ko dhai hazaar udhaar diye", "haan");
    await page.getByRole("button", { name: "Bolkar entry" }).last().click();
    await sheet().getByText("Ramesh Kumar ko ₹2,500 udhaar diye").first().waitFor();
    await page.screenshot({ path: `${shots}/v1-confirm.png` });
    await sheet().getByText("Save ho gaya.").last().waitFor();
    const spoken = await page.evaluate(() => window.__spoken);
    if (!spoken.some((s) => s.includes("रमेश") || s.includes("Ramesh Kumar")))
      throw new Error("read-back not spoken: " + JSON.stringify(spoken));
    if (!spoken.some((s) => s.includes("सही है"))) throw new Error("no confirm prompt spoken");
    const lang = await page.evaluate(() => window.__lastLang);
    if (lang !== "hi-IN") throw new Error("recognition lang " + lang);
    await closeSheet();
    await page.getByText("₹20,950").first().waitFor();
  });

  await step('spoken correction "300 nahi 400" then confirm', async () => {
    await say("Sunita ko 300 udhaar diye", "300 nahi 400", "haan ji");
    await page.getByRole("button", { name: "Bolkar entry" }).last().click();
    await sheet().getByText("haan ji").waitFor();
    await sheet().getByText("Save ho gaya.").last().waitFor();
    const spoken = await page.evaluate(() => window.__spoken.join(" | "));
    if (!/₹400/.test(spoken) || !/₹300/.test(spoken))
      throw new Error("expected read-backs of 300 then 400: " + spoken);
    await closeSheet();
    await page.getByText("₹21,350").first().waitFor();
  });

  await step("typed input: direction question answered by tap", async () => {
    await page.getByRole("button", { name: "Bolkar entry" }).last().click();
    await page.evaluate(() => {
      window.__speechQueue = [];
    });
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("Ramesh 500");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet().getByText("Aapne paise diye, ya aapko mile?").first().waitFor();
    await page.screenshot({ path: `${shots}/v2-clarify.png` });
    await sheet().getByRole("button", { name: "Mujhe mile ₹500" }).click();
    await sheet().getByText("Ramesh Kumar se ₹500 mile").first().waitFor();
    await sheet().getByRole("button", { name: "Haan, save karo" }).click();
    await sheet().getByText("Save ho gaya.").last().waitFor();
  });

  await step('ambiguous "kal" asks yesterday or tomorrow', async () => {
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("Gupta ko kal 700 udhaar");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet().getByText("Kal matlab beeta hua kal, ya aane wala kal?").first().waitFor();
    await sheet()
      .getByRole("button", { name: /Beeta kal/ })
      .click();
    await sheet().getByText("Gupta Hardware ko ₹700 udhaar diye").first().waitFor();
    await sheet().getByText("Kal (beeta)").first().waitFor();
    await sheet().getByRole("button", { name: "Nahi", exact: true }).click();
    await sheet().getByText("Theek hai, save nahi kiya.").waitFor();
  });

  await step("Devanagari input and new customer", async () => {
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("कमला आंटी को 250 उधार दिए");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet()
      .getByText(/कमला आंटी ko ₹250 udhaar diye/)
      .first()
      .waitFor();
    await sheet().getByText("Naya customer banega").first().waitFor();
    await sheet().getByRole("button", { name: "Haan, save karo" }).click();
    await sheet().getByText("Save ho gaya.").last().waitFor();
  });

  await step("voice undo of the last entry", async () => {
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("pichhli entry hatao");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet()
      .getByText(/Yeh entry hatani hai: Udhaar diya · कमला आंटी · ₹250/)
      .first()
      .waitFor();
    await sheet().getByRole("button", { name: "Haan, save karo" }).click();
    await sheet().getByText("Save ho gaya.").last().waitFor();
  });

  await step("expense with category question", async () => {
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("kharcha 500");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet().getByText("Kis cheez ka kharcha?").first().waitFor();
    await sheet().getByRole("button", { name: "Bijli" }).click();
    await sheet().getByText("₹500 ka kharcha: Bijli").first().waitFor();
    await sheet().getByRole("button", { name: "Haan, save karo" }).click();
    await sheet().getByText("Save ho gaya.").last().waitFor();
  });

  await step("large amount + overpayment warnings", async () => {
    await sheet().getByPlaceholder("Ya yahan likhiye…").fill("Ramesh se 75000 mile");
    await sheet().getByRole("button", { name: "Bhejein" }).click();
    await sheet().getByText("Badi rakam hai, dhyan se check karein.").waitFor();
    await sheet()
      .getByText(/Ramesh Kumar ka baaki sirf/)
      .waitFor();
    await page.screenshot({ path: `${shots}/v3-warnings.png` });
    await sheet().getByRole("button", { name: "Nahi", exact: true }).click();
  });

  await step("mic permission denied shows guidance", async () => {
    await say("!denied");
    await sheet().getByRole("button", { name: "Mic dabaiye aur boliye" }).click();
    await sheet()
      .getByText(/Mic ki permission band hai/)
      .waitFor();
    await closeSheet();
  });

  await step("ledger reflects voice entries", async () => {
    // 18,450 + 2,500 + 400 - 500 (Ramesh paid) = 20,850 ; Kamla 250 reversed
    await page.getByText("₹20,850").first().waitFor();
    await page.getByRole("link", { name: "Hisaab" }).click();
    await page
      .getByText("Bol kar")
      .first()
      .waitFor({ state: "attached" })
      .catch(() => {});
  });

  // Browser without speech recognition
  const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page2.addInitScript(() => {
    delete window.webkitSpeechRecognition;
    delete window.SpeechRecognition;
  });
  await step("unsupported browser: explains and typing still works", async () => {
    await page2.goto(`${B}/demo`);
    await page2.getByText("₹18,450").first().waitFor();
    await page2.getByRole("button", { name: "Bolkar entry" }).last().click();
    await page2
      .locator("dialog[open]")
      .getByText(/Is browser mein bolkar entry nahi ho sakti/)
      .waitFor();
    await page2
      .locator("dialog[open]")
      .getByPlaceholder("Ya yahan likhiye…")
      .fill("Anil ne 650 diye");
    await page2.locator("dialog[open]").getByRole("button", { name: "Bhejein" }).click();
    await page2.locator("dialog[open]").getByText("Anil Tailor se ₹650 mile").first().waitFor();
  });

  console.log("console errors:", errors.length ? errors : "none");
  await browser.close();
})().catch(() => process.exit(1));
