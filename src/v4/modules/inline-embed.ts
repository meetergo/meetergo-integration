/**
 * Meetergo v4 — Inline Embed Module
 *
 * Handles `.meetergo-iframe` class containers and programmatic inline embeds.
 *
 * Upgrades from v3:
 *   - Two-phase iframe sizing:
 *       Phase 1 — first height message → set instantly (no transition)
 *       Phase 2 — subsequent messages → smooth cubic-bezier transition
 *   - bookerViewed event via IntersectionObserver
 *   - data-meetergo-link attribute support (zero-JS inline embed)
 *   - Color scheme flash prevention via IframeFactory
 */

import { isTrustedFrameOrigin, parseHeightFromMessage } from "../../utils/iframe-height.js";
import { createIframe } from "../utils/iframe-factory.js";
import { watchFrame } from "../core/frame.js";

import type { EventBus } from "../core/event-bus.js";
import type { InlineEmbedConfig, MeetergoPrefill, NamespaceConfig } from "../types/index.js";

declare const __MG_CDN__: boolean;

const MIN_HEIGHT_CHANGE_PX = 10;

/** Walk up the DOM to find the nearest scrollable ancestor, or null if none (falls back to window). */
function getScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflow = style.overflow + style.overflowY;
    if (/auto|scroll/.test(overflow) && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}
interface ManagedInline {
  container: HTMLElement;
  iframe: HTMLIFrameElement;
  abortController: AbortController;
  cleanup: () => void;
  intersectionObserver: IntersectionObserver | null;
  colorSchemeHandle: { stop(): void } | null;
}

export class InlineEmbedManager {
  private readonly ns: string;
  private readonly bus: EventBus;
  private readonly config: NamespaceConfig;
  private managed: Map<HTMLElement, ManagedInline> = new Map();

  constructor(ns: string, bus: EventBus, config: NamespaceConfig) {
    this.ns = ns;
    this.bus = bus;
    this.config = config;
  }

  /**
   * Scan the DOM for `.meetergo-iframe` elements and initialize them.
   * Safe to call multiple times — already-initialized containers are skipped.
   */
  parseDOM(): void {
    const containers = document.querySelectorAll<HTMLElement>(".meetergo-iframe:not([data-mg-bound])");
    for (const container of containers) {
      const link = container.getAttribute("data-src") ?? container.getAttribute("data-link") ?? container.getAttribute("link") ?? "";
      if (!link) continue;
      const align = container.getAttribute("data-align") as "left" | "center" | "right" | null;
      this.embed({ link, elementOrSelector: container, ...(align && { alignment: align }) });
    }
  }

  /**
   * Programmatically embed a booking iframe inside a given container.
   */
  embed(config: InlineEmbedConfig): void {
    const container = this.resolveContainer(config.elementOrSelector);
    if (!container) {
      this.bus.emit("linkFailed", { code: 0, msg: "Inline embed: container not found", url: config.link });
      return;
    }

    if (this.managed.has(container)) return; // already bound

    container.setAttribute("data-mg-bound", "true");
    container.classList.add("mg-inline");
    const alignment = config.alignment ?? this.config.iframeAlignment;
    if (alignment) {
      container.setAttribute("data-align", alignment);
      // Apply margin directly as inline style — more reliable than CSS attribute selectors
      // across all browsers and regardless of CSS injection timing.
      if (alignment === "left") {
        container.style.marginLeft = "0";
        container.style.marginRight = "auto";
      } else if (alignment === "center") {
        container.style.marginLeft = "auto";
        container.style.marginRight = "auto";
      } else if (alignment === "right") {
        container.style.marginLeft = "auto";
        container.style.marginRight = "0";
      }
    }

    const extraParams: Record<string, string> = {};
    const prefill: MeetergoPrefill = { ...this.config.prefill, ...config.prefill };

    const intent = typeof __MG_CDN__ !== "undefined" || this.config.loading === "intent";
    const hint = container.getAttribute("data-meetergo-height");
    const initialHeight = this.config.iframeHeight ? `${this.config.iframeHeight}px` :
      intent && hint && typeof CSS !== "undefined" && CSS.supports("height", hint) ? hint : "700px";
    const { iframe, colorSchemeHandle } = createIframe({
      link: config.link,
      ns: this.ns,
      label: "Meetergo booking calendar",
      extraParams,
      prefill,
      forwardQueryParams: this.config.forwardQueryParams,
      origin: this.config.origin ?? "*",
      height: initialHeight,
      skipColorSchemeSync: intent,
      uiDebug: this.config.uiDebug,
      iframeAttrs: this.config.iframeAttrs,
    });

    // Show spinner while loading
    const spinner = this.createSpinner();
    if (intent) {
      iframe.style.minHeight = "0";
      if (container.hasAttribute("data-meetergo-lite")) {
        container.style.position = "relative";
        container.style.maxWidth = "100%";
      }
      container.style.removeProperty("--mg-reserved-height");
      spinner.style.cssText = "position:absolute;inset:0;transform:none;width:100%;height:100%;border:0;border-radius:12px;animation:none;pointer-events:none;background:linear-gradient(#8882 0 0) 7% 9%/40% 5%,repeating-linear-gradient(#8881 0 32px,transparent 32px 48px) 50% 70%/86% 68%;background-repeat:no-repeat";
    }
    container.querySelector("[data-meetergo-fallback]")?.remove();
    container.appendChild(spinner);
    container.appendChild(iframe);

    const stop = intent ? watchFrame(iframe, this.config, this.bus, () => spinner.remove()) : undefined;
    if (!intent) iframe.addEventListener("load", () => {
      spinner.remove();
      this.bus.emit("linkReady", {});
    }, { once: true });

    if (!intent) iframe.addEventListener("error", () => {
      spinner.remove();
      this.bus.emit("linkFailed", { code: 0, msg: "Iframe load error", url: iframe.src });
    }, { once: true });

    const abort = new AbortController();

    // Two-phase height resize handler
    let phase: 1 | 2 = 1;
    let lastHeight = 0;

    const messageHandler = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow) return;
      // Its own frame may sit on a customer's booking domain.
      if (!isTrustedFrameOrigin(e.origin, iframe)) return;

      const data = e.data as Record<string, unknown>;
      const newHeight = parseHeightFromMessage(data);

      // scrollByDistance — booking page asks parent to scroll by N pixels
      if (
        (data?.event === "meetergo:scroll_by_distance" || data?.type === "meetergo:scroll-by-distance") &&
        typeof (data?.data as Record<string, unknown>)?.distance === "number"
      ) {
        const distance = (data.data as { distance: number }).distance;
        const scrollable = getScrollableAncestor(container);
        if (scrollable) {
          scrollable.scrollTo({ top: scrollable.scrollTop + distance, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        } else {
          window.scrollBy({ top: distance, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
        return;
      }

      // linkFailed postMessage from booking page
      if (data?.event === "meetergo:link_failed" || data?.type === "meetergo:linkFailed") {
        if (!intent) this.bus.emit("linkFailed", { code: 0, msg: "Booking page reported failure", url: iframe.src });
        return;
      }

      if (newHeight === null || Math.abs(newHeight - lastHeight) < MIN_HEIGHT_CHANGE_PX) return;
      lastHeight = newHeight;

      if (phase === 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        // Instant set — no transition
        iframe.style.transition = "none";
        iframe.style.height = `${newHeight}px`;
        phase = 2;
      } else {
        // Smooth transition
        iframe.style.transition = "height 0.3s cubic-bezier(0.4, 0, 0.2, 1)";
        iframe.style.height = `${newHeight}px`;
      }
    };

    window.addEventListener("message", messageHandler, { signal: abort.signal });

    // IntersectionObserver → bookerViewed event
    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      let viewed = false;
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          if (!viewed && entries[0]?.isIntersecting) {
            viewed = true;
            this.bus.emit("bookerViewed", { link: config.link, slotsLoaded: phase > 1 });
            intersectionObserver?.disconnect();
          }
        },
        { threshold: 0.25 }
      );
      intersectionObserver.observe(container);
    }

    this.managed.set(container, {
      container,
      iframe,
      abortController: abort,
      cleanup: () => { stop?.(); spinner.remove(); window.removeEventListener("message", messageHandler); },
      intersectionObserver,
      colorSchemeHandle,
    });
  }

  removeEmbed(containerOrSelector: string | HTMLElement): void {
    const container = this.resolveContainer(containerOrSelector);
    if (!container) return;
    const entry = this.managed.get(container);
    if (!entry) return;

    entry.abortController.abort();
    entry.cleanup();
    entry.intersectionObserver?.disconnect();
    entry.colorSchemeHandle?.stop();
    container.removeAttribute("data-mg-bound");
    entry.iframe.remove();
    this.managed.delete(container);
  }

  destroy(): void {
    for (const container of [...this.managed.keys()]) {
      this.removeEmbed(container);
    }
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private resolveContainer(el: string | HTMLElement): HTMLElement | null {
    if (typeof el === "string") {
      return document.querySelector<HTMLElement>(el);
    }
    return el;
  }

  private createSpinner(): HTMLElement {
    const spinner = document.createElement("div");
    spinner.className = "mg-spinner";
    spinner.setAttribute("role", "status");
    spinner.setAttribute("aria-label", "Loading");
    return spinner;
  }
}
