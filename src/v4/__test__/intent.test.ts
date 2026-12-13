import { MeetergoSDK } from "../core/sdk";
import { fetchLinkCard, clearLinkCardCache } from "../design/link-card";

const link = "https://calendar.example/anna/intro";
let sdk: MeetergoSDK;
let mg: ReturnType<MeetergoSDK["buildSDKCallable"]>;
const getFrame = () => document.querySelector("iframe")!;
function message(event: string, extra = {}) {
  window.dispatchEvent(
    new MessageEvent("message", {
      origin: new URL(link).origin,
      source: getFrame().contentWindow,
      data: { event, ...extra },
    }),
  );
}

beforeEach(() => {
  jest.useFakeTimers("modern");
  document.body.innerHTML = "";
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  sdk = new MeetergoSDK("intent");
  mg = sdk.buildSDKCallable();
  sdk.startScanner();
});

afterEach(() => {
  sdk.destroy();
  jest.useRealTimers();
});

it("preloads directly in the final container and evicts after a successful booking", () => {
  mg("preload", { link });
  const first = getFrame();
  const parent = first.parentNode;
  expect(mg.ns.default.isModalOpen()).toBe(false);
  mg.modal({ link });
  expect(getFrame()).toBe(first);
  expect(first.parentNode).toBe(parent);
  message("booking-successful");
  mg.closeModal();
  mg.modal({ link });
  expect(getFrame()).not.toBe(first);
  jest.advanceTimersByTime(310);
  expect(getFrame()).not.toBeNull();
});

it("expires idle documents and never reuses a different visitor's prefill", () => {
  mg.init({ prerender: { fullReloadTTL: 1000 } });
  mg.modal({ link, params: { name: "Anne" } });
  const first = getFrame();
  mg.closeModal();
  mg.modal({ link, params: { name: "Bob" } });
  expect(getFrame()).not.toBe(first);
  expect(getFrame().src).toContain("name=Bob");
  mg.closeModal();
  jest.advanceTimersByTime(1050);
  expect(getFrame()).toBeNull();
});

it("keeps the original booking callbacks, reports scoped analytics once and never exposes form data", () => {
  const events: unknown[] = [];
  const listener = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("meetergo:analytics", listener);
  const old = jest.fn();
  mg.init({ onSuccess: old });
  mg.modal({ link, ns: "sales" });
  message("meetergo:booking-started");
  message("meetergo:booking-started");
  message("booking-successful", { data: { email: "private" } });
  window.removeEventListener("meetergo:analytics", listener);
  expect(old).toHaveBeenCalledTimes(1);
  expect(events).toEqual(
    ["modalOpened", "bookingStarted", "bookingSuccessful"].map((event) => ({ event, namespace: "sales" })),
  );
});

it("reports one failure with a direct link then recovers on a late ready signal", () => {
  mg.modal({ link });
  jest.advanceTimersByTime(15100);
  expect(document.querySelector("a")?.href).toBe(link);
  expect(mg.diagnostics().failures).toBe(1);
  message("meetergo:content-ready");
  expect(document.querySelector("a")).toBeNull();
  expect(getFrame().style.opacity).toBe("");
});

it("reads the current prefill when a website reuses a button and cleans up on destroy", async () => {
  document.body.innerHTML = '<button data-meetergo-link="" data-meetergo-prefill-name="old"></button>';
  await Promise.resolve();
  const btn = document.querySelector("button")!;
  btn.dataset.meetergoLink = link;
  await Promise.resolve();
  btn.dataset.meetergoPrefillName = "new";
  btn.click();
  expect(getFrame().src).toContain("name=new");
  mg.destroy();
  btn.click();
  expect(getFrame()).toBeNull();
  mg.init({});
  btn.click();
  expect(getFrame().src).toContain("name=new");
});

it("refreshes the availability card after one minute and shares concurrent requests", async () => {
  const original = global.fetch;
  try {
    clearLinkCardCache();
    let count = 0;
    global.fetch = (async () => ({
      ok: true,
      json: async () => ({ host: { name: String(++count) } }),
    })) as typeof fetch;
    const load = () => fetchLinkCard(link, "Europe/Berlin", "de");
    const result = await Promise.all([load(), load()]);
    expect(result.map((r) => r?.host?.name)).toEqual(["1", "1"]);
    jest.advanceTimersByTime(60001);
    expect((await load())?.host?.name).toBe("2");
  } finally {
    global.fetch = original;
    clearLinkCardCache();
  }
});

it("opens a declarative sidebar without a separate widget configuration", async () => {
  document.body.innerHTML = `<button data-meetergo-link="${link}" data-meetergo-layout="sidebar"></button>`;
  await Promise.resolve();
  const button = document.querySelector("button")!;
  button.click();
  expect(getFrame().src).toContain(link);
  expect(document.querySelector(".mg-sidebar.open")).toBeTruthy();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(document.activeElement).toBe(button);
});

it("ignores modal and booking messages from an unrelated page", () => {
  const success = jest.fn();
  mg.init({ onSuccess: success });
  for (const event of ["open-modal", "booking-successful"]) {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://localhost.unrelated.example",
        source: window,
        data: { event, data: { link } },
      }),
    );
  }
  expect(getFrame()).toBeNull();
  expect(success).not.toHaveBeenCalled();
});
