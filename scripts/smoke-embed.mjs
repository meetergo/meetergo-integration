// Run after build-v4. Serve the built bundles and a controlled cross-origin
// booking document. Count document boots, including those served from cache.
import { createRequire } from "node:module";
import { strict as assert } from "node:assert";
import { resolve, basename } from "node:path";
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || "playwright-core");
const link = "https://booking.example/anna/intro";
const script = '<script defer src="https://cdn.meetergo.com/v4/integration.js"></script>';
const inline = '<div class="meetergo-iframe" data-src="' + link + '"></div>';

async function test(engine) {
  const browser = await pw[engine].launch();
  try {
    async function host(body, entry = script) {
      const p = await browser.newPage({
        viewport: { width: 375, height: 812 },
        locale: "de-DE",
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      p.setDefaultTimeout(4000);
      await p.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === "site.example")
          return route.fulfill({
            contentType: "text/html",
            body:
              '<!doctype html><body style="margin:0;overflow:auto"><main></main><script>window.boots=0;window.opens=0;window.events=[];window.addEventListener("message",e=>{if(e.data.boot)boots++})</script>' +
              body +
              entry,
          });
        if (url.hostname === "cdn.meetergo.com")
          return route.fulfill({
            contentType: "application/javascript",
            path: resolve(
              "dist/v4",
              url.pathname.endsWith("/integration.js") ? "browser-ultra.js" : basename(url.pathname),
            ),
          });
        if (url.pathname === "/api/embed/link-card")
          return route.fulfill({ json: {}, headers: { "Access-Control-Allow-Origin": "*" } });
        if (url.hostname === "booking.example")
          return route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><input><script>parent.postMessage({boot:true},"*");parent.postMessage({event:"meetergo:page_height",payload:{height:260}},"*")</script>',
          });
        return route.abort();
      });
      await p.goto("https://site.example/?utm_source=demo");
      if (entry === script)
        await p.evaluate(() =>
          meetergo("on", {
            action: "*",
            callback: (e) => {
              events.push(e.event);
              if (e.event === "modalOpened") opens++;
            },
          }),
        );
      return p;
    }
    for (const design of ["classic", "2026"]) {
      const p = await host(
        `<script>window.meetergo={q:[["init",{floatingButton:{link:"${link}",design:"${design}"}}]]}</script>`,
      );
      const button = p.locator(design === "classic" ? ".mg-float-button" : ".pill");
      await button.waitFor();
      assert.equal(await p.frames().length, 1, "no hidden booking document");
      await button.click();
      const frame = p.locator(design === "classic" ? "#mg-default-modal iframe" : "#mg-default-modal-2026 iframe");
      await frame.waitFor();
      await frame.contentFrame().locator("input").fill("progress");
      await p.keyboard.press("Escape");
      // Escape in the child document need not propagate to the host.
      await p.evaluate(() => meetergo("closeModal"));
      const warm = await button.evaluate(async (el) => {
        const start = performance.now();
        el.click();
        // One paint opportunity, with reduced motion enabled.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return performance.now() - start;
      });
      assert.ok(await frame.isVisible(), "reopened frame visible after a paint");
      console.log(engine, design, "warm reopen (ms)", Math.round(warm));
      await p.waitForTimeout(400);
      assert.equal(await frame.count(), 1, "reopen survives previous close");
      assert.equal(await frame.contentFrame().locator("input").inputValue(), "progress");
      assert.deepEqual(await p.evaluate(() => [boots, opens]), [1, 2]);
      assert.match(await frame.getAttribute("src"), /utm_source=demo/);
      await p.evaluate(() => meetergo("closeModal"));
      assert.equal(await p.evaluate(() => document.body.style.overflow), "auto");
      await p.evaluate((link) => meetergo("modal", { link, params: { name: "Other" } }), link);
      await p.waitForFunction(() => boots === 2);
      await p.close();
    }
    for (const design of ["classic", "2026"]) {
      const p = await host(
        `<script>window.meetergo={q:[["init",{sidebar:{link:"${link}",design:"${design}"}}]]}</script>`,
      );
      const tab = p.locator(design === "classic" ? ".mg-sidebar-toggle" : ".edge");
      await tab.waitFor();
      assert.equal(await p.evaluate(() => boots), 0);
      await p.evaluate(() => meetergo.setPrefill({ name: "Ada" }));
      await tab.click();
      await p.waitForFunction(() => boots === 1);
      assert.match(await p.locator("iframe").getAttribute("src"), /name=Ada/);
      await p.keyboard.press("Escape");
      await tab.click();
      await p.waitForTimeout(100);
      assert.equal(await p.evaluate(() => boots), 1);
      await p.frames()[1].evaluate(() => parent.postMessage({ event: "booking-successful" }, "*"));
      await p.waitForFunction(() => events.includes("bookingSuccessful"));
      await p.keyboard.press("Escape");
      await tab.click();
      await p.waitForFunction(() => boots === 2);
      await p.close();
    }

    const video = await host(`<script>window.meetergo={q:[["init",{videoEmbed:{
      design:"2026",videoSrc:"https://site.example/demo.mp4",bookingLink:"${link}"
    }}]]}</script>`);
    await video.locator(".vw").waitFor();
    assert.equal(await video.locator('script[src*="design-2026."]').count(), 0);
    await video.locator(".hit").click();
    await video.locator(".cta").click();
    await video.waitForFunction(() => boots === 1);
    assert.equal(await video.locator("#mg-default-modal-2026 iframe").count(), 1);
    await video.close();

    const lazy = await host(
      `<script>
      window.polls=0;
      const interval=window.setInterval;
      window.setInterval=function(fn,delay,...args){
        if(delay===50)polls++;
        return interval(fn,delay,...args);
      };
      </script><div style="height:30000px"></div>` +
        inline.replace("<div ", '<div data-meetergo-prefill-email="anna@example.com" '),
    );
    const offscreen = lazy.locator("iframe");
    assert.equal(await offscreen.count(), 1);
    assert.equal(await lazy.evaluate(() => polls), 0);
    assert.match(decodeURIComponent(await offscreen.getAttribute("src")), /email=anna@example.com/);
    await offscreen.scrollIntoViewIfNeeded();
    await lazy.waitForFunction(() => document.querySelector("iframe")?.offsetHeight === 260);
    assert.equal(await offscreen.evaluate((el) => el.style.opacity), "");
    assert.equal(await offscreen.evaluate((el) => el.style.colorScheme), "dark");
    assert.equal(await lazy.evaluate(() => polls), 0);
    await lazy.close();

    const adaptive = await host(`<button data-meetergo-style style="background:#04564b;border-radius:8px">Site</button>
      <script>window.meetergo={q:[["init",{floatingButton:{link:"${link}",design:"2026",matchWebsite:true}}]]}</script>`);
    assert.equal(
      await adaptive.locator(".pill").evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(4, 86, 75)",
    );
    assert.equal(await adaptive.locator(".pill").evaluate((el) => getComputedStyle(el).borderTopLeftRadius), "8px");
    assert.equal(
      await adaptive.locator(".launch").evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(27, 30, 37)",
    );
    await adaptive.close();

    const lite = await host(
      inline.replace("<div ", "<div data-meetergo-lite "),
      '<script defer src="https://cdn.meetergo.com/v5/inline.js"></script>',
    );
    await lite.waitForFunction(() => document.querySelector("iframe")?.offsetHeight === 260);
    assert.equal(await lite.evaluate(() => typeof window.meetergo), "undefined");
    const booking = lite.frames().find((f) => f.url().startsWith(link));
    await booking.evaluate((link) => parent.postMessage({ event: "open-modal", data: { link } }, "*"), link);
    await lite.waitForFunction(() => boots === 2);
    assert.equal(await lite.locator("#mg-default-modal iframe").count(), 1);
    assert.equal(await lite.locator("#mg-v4-live-region").count(), 1);
    await lite.close();

    const p = await host(inline + script);
    assert.equal(await p.evaluate(() => meetergo.diagnostics().duplicates), true);
    await p.waitForFunction(() => document.querySelector("iframe")?.offsetHeight === 260);
    assert.equal(await p.locator("iframe").count(), 1);
    await p.evaluate(async (markup) => {
      document.querySelector(".meetergo-iframe").remove();
      for (let i = 0; i < 10; i++) {
        document.querySelector("main").innerHTML = markup;
        await Promise.resolve();
        document.querySelector("main").replaceChildren();
        await Promise.resolve();
      }
    }, inline);
    assert.equal(await p.evaluate(() => meetergo.__sdk.namespaces.get("default").inlineEmbed.managed.size), 0);
    assert.equal(
      await p.evaluate(async () => {
        const original = document.querySelectorAll.bind(document);
        let scans = 0;
        document.querySelectorAll = (s) => {
          scans++;
          return original(s);
        };
        for (let i = 0; i < 200; i++) {
          document.body.appendChild(document.createElement("span"));
          await Promise.resolve();
        }
        return scans;
      }),
      0,
    );
    await p.close();
    console.log(engine, "passed");
  } finally {
    await browser.close();
  }
}
for (const name of ["chromium", "firefox", "webkit"]) await test(name);
