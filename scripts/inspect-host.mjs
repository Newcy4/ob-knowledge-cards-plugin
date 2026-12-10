import { chromium } from "playwright";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
for (const page of browser.contexts()[0].pages()) {
  console.log(
    JSON.stringify({
      url: page.url(),
      state: await page.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.slice(0, 1400),
        vault: globalThis.app?.vault?.adapter?.basePath,
      })),
    }),
  );
}
await browser.close();
