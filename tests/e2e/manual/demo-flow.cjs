const { chromium } = require("playwright");
const B = "http://localhost:3123";
const shots = process.argv[2] || require("os").tmpdir();
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  const step = async (name, fn) => {
    try {
      await fn();
      console.log("ok -", name);
    } catch (e) {
      console.log("FAIL -", name, e.message.split("\n")[0]);
      await page.screenshot({
        path: `${shots}/fail-${name.replace(/\W+/g, "_")}.png`,
        fullPage: true,
      });
      throw e;
    }
  };
  const toCollect = () =>
    page.locator("main section").first().locator("span.font-display").first().innerText();

  await step("demo dashboard loads with seed totals", async () => {
    await page.goto(`${B}/demo`);
    await page.getByText("Demo: sample data, sirf is browser mein").waitFor();
    await page.getByText("₹18,450").first().waitFor();
    await page.screenshot({ path: `${shots}/1-dashboard.png`, fullPage: true });
  });

  await step("record credit with confirmation", async () => {
    await page.getByRole("button", { name: "Udhaar diya" }).first().click();
    await page.getByLabel("Kitne rupaye?").fill("2,500");
    await page.getByPlaceholder("Naam ya number se dhoondhein").fill("rames");
    await page.getByRole("button", { name: /Ramesh Kumar/ }).click();
    await page.screenshot({ path: `${shots}/2-form.png`, fullPage: true });
    await page.getByRole("button", { name: "Aage badhein" }).click();
    await page.getByText("Ramesh Kumar ko ₹2,500 udhaar diye").waitFor();
    await page.screenshot({ path: `${shots}/3-confirm.png` });
    await page.getByRole("button", { name: "Haan, save karo" }).click();
    await page.getByText("Save ho gaya").waitFor();
    await page.getByText("₹20,950").first().waitFor();
  });

  await step("undo creates a confirmed reversal", async () => {
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText(/Yeh entry hatani hai: Udhaar diya · Ramesh Kumar · ₹2,500/).waitFor();
    await page.getByRole("button", { name: "Haan, save karo" }).click();
    await page.getByText("Save ho gaya").waitFor();
    await page.getByText("₹18,450").first().waitFor();
  });

  await step('saying "Nahi" saves nothing', async () => {
    await page.getByRole("button", { name: "Kharcha" }).first().click();
    await page.getByLabel("Kitne rupaye?").fill("999");
    await page.getByRole("button", { name: "Bijli" }).click();
    await page.getByRole("button", { name: "Aage badhein" }).click();
    await page.getByText("₹999 ka kharcha: Bijli").waitFor();
    await page.getByRole("button", { name: "Nahi" }).click();
    await page.getByLabel("Kitne rupaye?").waitFor(); // back on the form, values kept
    await page.getByRole("button", { name: "Rehne dein" }).click();
  });

  await step("validation blocks a bad amount", async () => {
    await page.getByRole("button", { name: "Udhaar diya" }).first().click();
    await page.getByLabel("Kitne rupaye?").fill("abc");
    await page.getByRole("button", { name: "Aage badhein" }).click();
    await page.getByText("Sahi rakam likhiye").waitFor();
    await page.getByText("Customer chuniye ya naam likhiye").waitFor();
    await page.getByRole("button", { name: "Rehne dein" }).click();
  });

  await step("new customer created atomically with a payment", async () => {
    await page.getByRole("button", { name: "Paise mile" }).first().click();
    await page.getByLabel("Kitne rupaye?").fill("300");
    await page.getByPlaceholder("Naam ya number se dhoondhein").fill("Kamla Aunty");
    await page.getByRole("button", { name: /Naya customer: "Kamla Aunty"/ }).click();
    await page.getByRole("button", { name: "UPI" }).click();
    await page.getByRole("button", { name: "Aage badhein" }).click();
    await page.getByText("Kamla Aunty se ₹300 mile").waitFor();
    await page.getByText("Naya customer banega").waitFor();
    await page.getByRole("button", { name: "Haan, save karo" }).click();
    await page.getByText("Save ho gaya").waitFor();
    await page.getByRole("link", { name: "Customers" }).click();
    await page.getByText("Kamla Aunty").waitFor();
    await page.screenshot({ path: `${shots}/4-customers.png`, fullPage: true });
  });

  await step("customer detail + correction", async () => {
    await page.getByRole("link", { name: /Sunita Devi/ }).click();
    await page.getByRole("heading", { name: "Sunita Devi" }).waitFor();
    await page.getByText("₹3,000").first().waitFor();
    await page.screenshot({ path: `${shots}/5-customer.png`, fullPage: true });
    await page.getByRole("button", { name: /Paise mile.*₹2,000/ }).click();
    await page.getByRole("button", { name: "Theek karein" }).click();
    await page.getByLabel("Kitne rupaye?").fill("2500");
    await page.getByRole("button", { name: "Aage badhein" }).click();
    await page.getByText("Purani entry hatakar nayi likhni hai").waitFor();
    await page.screenshot({ path: `${shots}/6-correct-confirm.png` });
    await page.getByRole("button", { name: "Haan, save karo" }).click();
    await page.getByText("Save ho gaya").waitFor();
    await page.getByText("₹2,500").first().waitFor();
    await page.getByText("Hata di gayi").first().waitFor();
    await page.getByText("Lena hai").first().waitFor();
    // balance 5000 - 2500 = 2500
    await page
      .locator('h1:has-text("Sunita Devi")')
      .locator("..")
      .locator("..")
      .getByText("₹2,500")
      .waitFor();
  });

  await step("history shows reversals and filters", async () => {
    await page.getByRole("link", { name: "Hisaab" }).click();
    await page.getByRole("heading", { name: "Hisaab" }).waitFor();
    await page
      .getByText(/Hatayi gayi: Paise mile/)
      .first()
      .waitFor();
    await page.getByRole("tab", { name: "Kharcha" }).click();
    await page.screenshot({ path: `${shots}/7-history.png`, fullPage: true });
  });

  await step("data persists across reload; language switch", async () => {
    await page.reload();
    await page.getByRole("tab", { name: "Kharcha" }).click();
    await page.getByRole("button", { name: "हिंदी" }).click();
    await page.getByRole("heading", { name: "हिसाब" }).waitFor();
    await page.getByRole("link", { name: "होम" }).click();
    await page.getByText("लेना है").first().waitFor();
    await page.screenshot({ path: `${shots}/8-hindi.png`, fullPage: true });
    await page.getByRole("button", { name: "English" }).click();
    await page.getByText("To collect").first().waitFor();
  });

  await step("reset demo restores the seed", async () => {
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Reset" }).click();
    await page.getByText("₹18,450").first().waitFor();
  });

  await step("no horizontal overflow at 360px", async () => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const p of ["/demo", "/demo/customers", "/demo/history", "/"]) {
      await page.goto(B + p);
      await page.waitForTimeout(400);
      const o = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (o) throw new Error("overflow on " + p);
    }
  });

  console.log("console errors:", errors.length ? errors : "none");
  await browser.close();
})().catch(() => process.exit(1));
