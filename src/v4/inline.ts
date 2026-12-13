/** Lightweight, declarative entry. A routing form can request the full modal SDK on demand. */
import { InlineEmbedManager } from "./modules/inline-embed.js";
import { EventBus } from "./core/event-bus.js";
import { frameNamespace } from "./core/frame.js";

const script = document.currentScript as HTMLScriptElement;
const sdkURL = new URL("integration.js", script.src).href;
const selector = "[data-meetergo-lite]";
if (!window.__mgInline) {
  window.__mgInline = frameNamespace;
  const bus = new EventBus("inline");
  const manager = new InlineEmbedManager("inline", bus, { ns: "inline", loading: "intent" });
  function visit(node: Element, remove = false) {
    const mount = (el: HTMLElement) => {
      if (remove) manager.removeEmbed(el);
      else if (el.dataset.src && !el.hasAttribute("data-mg-bound")) {
        manager.embed({ link: el.dataset.src, elementOrSelector: el });
      }
    };
    if (node instanceof HTMLElement && node.matches(selector)) mount(node);
    if (node.childElementCount) node.querySelectorAll<HTMLElement>(selector).forEach(mount);
  }
  function start() {
    visit(document.body);
    new MutationObserver((records) => {
      for (const record of records) {
        for (const n of record.removedNodes) if (n instanceof Element && !n.isConnected) visit(n, true);
        for (const n of record.addedNodes) if (n instanceof Element && n.isConnected) visit(n);
        if (record.type === "attributes" && record.target instanceof HTMLElement && record.target.matches(selector)) {
          manager.removeEmbed(record.target);
          visit(record.target);
        }
      }
    }).observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-src"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  let loading = false;
  window.addEventListener("message", (e) => {
    if (frameNamespace(e) !== "inline") return;
    if (e.data?.event === "booking-successful") bus.emit("bookingSuccessful", {});
    if (e.data?.event !== "open-modal" || !e.data.data?.link || window.meetergo?.version || loading) return;
    loading = true;
    const script = document.createElement("script");
    script.src = sdkURL;
    script.onload = () => {
      loading = false;
      window.meetergo("modal", e.data.data);
    };
    script.onerror = () => {
      loading = false;
      bus.emit("linkFailed", {});
    };
    document.head.appendChild(script);
  });
}
