/**
 * Meetergo v4 — Data Attribute Scanner (NEW)
 *
 * Provides a zero-JS embed API via HTML attributes:
 *
 *   <button data-meetergo-link="https://cal.meetergo.com/user/event">Book</button>
 *   <button data-meetergo-link="..." data-meetergo-layout="sidebar">Book via sidebar</button>
 *   <div    data-meetergo-link="..." data-meetergo-layout="inline">  (inline embed)  </div>
 *
 * Supported attributes:
 *   data-meetergo-link        — booking URL (required)
 *   data-meetergo-ns          — namespace to route to (default: "default")
 *   data-meetergo-layout      — "modal" (default) | "sidebar" | "inline"
 *   data-meetergo-prefill-*   — prefill fields (e.g. data-meetergo-prefill-email)
 *   data-meetergo-config      — JSON config object, e.g. '{"theme":"dark","layout":"month_view"}'
 *   data-meetergo-design      — "2026" | "classic": modal design for this element
 *
 * Uses MutationObserver for SPA compatibility.
 */

const BOUND_ATTR = "data-mg-bound";
const LINK_ATTR = "data-meetergo-link";
/** v3 backwards-compat: class="meetergo-modal-button" link="https://..." */
const V3_BTN_CLASS = "meetergo-modal-button";
/** v3 inline embed: class="meetergo-iframe" data-src="..." */
const V3_IFRAME_CLASS = "meetergo-iframe";

const SELECTOR = `[${LINK_ATTR}],.${V3_BTN_CLASS},.${V3_IFRAME_CLASS}`;

export interface DataAttrScannerCallbacks {
  removeInline: (el: HTMLElement) => void;
  openModal: (link: string, ns: string, prefill: Record<string, string>, design?: string) => void;
  openSidebar: (ns: string, link: string, trigger: HTMLElement) => void;
  embedInline: (link: string, container: HTMLElement, ns: string, prefill: Record<string, string>) => void;
}

export class DataAttrScanner {
  private observer: MutationObserver | null = null;
  private triggers = new WeakSet<HTMLElement>();
  active = false;

  constructor(private callbacks: DataAttrScannerCallbacks) {}

  start(): void {
    this.active = true;
    this.scan();
    if (this.observer || typeof MutationObserver === "undefined") return;
    this.observer = new MutationObserver((records) => {
      const updated = new Set<HTMLElement>();
      for (const record of records) {
        if (record.type === "attributes") {
          const el = record.target as HTMLElement;
          if (el.matches(SELECTOR) || el.hasAttribute(BOUND_ATTR)) updated.add(el);
          continue;
        }
        for (const node of record.removedNodes) {
          if (!(node instanceof HTMLElement) || node.isConnected) continue;
          if (node.hasAttribute(BOUND_ATTR)) this.callbacks.removeInline(node);
          for (const child of node.querySelectorAll<HTMLElement>("[data-mg-bound]")) {
            this.callbacks.removeInline(child);
          }
        }
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || !node.isConnected) continue;
          if (node.matches(SELECTOR)) this.bind(node);
          if (node.childElementCount) this.scan(node);
        }
      }
      for (const el of updated) {
        if (!el.isConnected) continue;
        this.callbacks.removeInline(el);
        this.bind(el);
      }
    });
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: [
        LINK_ATTR,
        "link",
        "data-src",
        "data-link",
        "data-meetergo-layout",
        "data-meetergo-ns",
        "data-meetergo-config",
      ],
    });
  }

  stop(): void {
    this.active = false;
    this.observer?.disconnect();
    this.observer = null;
  }

  scan(root: Document | HTMLElement = document): void {
    for (const el of root.querySelectorAll<HTMLElement>(SELECTOR)) this.bind(el);
  }

  private read(el: HTMLElement) {
    const inline = !el.hasAttribute(LINK_ATTR) && el.classList.contains(V3_IFRAME_CLASS);
    const layout = inline ? "inline" : el.getAttribute("data-meetergo-layout") || "modal";
    const link = inline
      ? el.dataset.src || el.dataset.link || el.getAttribute("link")
      : el.getAttribute(LINK_ATTR) || (el.classList.contains(V3_BTN_CLASS) && el.getAttribute("link"));
    return { link, layout, ns: el.getAttribute("data-meetergo-ns") || "default" };
  }

  private bind(el: HTMLElement): void {
    if (el.hasAttribute("data-meetergo-lite")) return;
    const { link, layout, ns } = this.read(el);
    if (!link) return;
    if (layout === "inline") {
      if (el.hasAttribute(BOUND_ATTR) && !this.triggers.has(el)) return;
      // Keep any existing trigger registered. It reads the live layout on click.
      el.setAttribute(BOUND_ATTR, "true");
      this.callbacks.embedInline(link, el, ns, this.prefill(el));
      return;
    }
    if (this.triggers.has(el)) {
      el.setAttribute(BOUND_ATTR, "true");
      return;
    }
    if (el.classList.contains(V3_BTN_CLASS) && !el.hasAttribute(LINK_ATTR)) el.setAttribute(LINK_ATTR, link);
    el.setAttribute(BOUND_ATTR, "true");
    this.triggers.add(el);
    const open = (event: Event) => {
      const current = this.read(el);
      if (!this.active || !current.link || current.layout === "inline") return;
      event.preventDefault();
      if (current.layout === "sidebar") this.callbacks.openSidebar(current.ns, current.link, el);
      else this.callbacks.openModal(current.link, current.ns, this.prefill(el), el.dataset.meetergoDesign);
    };
    el.addEventListener("click", open);
    if (el.tagName !== "BUTTON" && el.tagName !== "A") {
      if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") open(e);
      });
    }
  }

  private prefill(el: HTMLElement): Record<string, string> {
    const result: Record<string, string> = {};
    try {
      const config = JSON.parse(el.dataset.meetergoConfig || "{}");
      for (const [k, v] of Object.entries(config)) if (typeof v === "string") result[k] = v;
    } catch {
      /* malformed optional configuration */
    }
    const prefix = "data-meetergo-prefill-";
    for (const attr of el.attributes) {
      if (attr.name.startsWith(prefix)) result[attr.name.slice(prefix.length)] = attr.value;
    }
    return result;
  }
}
