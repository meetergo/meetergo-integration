/**
 * Meetergo v4 — Modal Manager
 *
 * Upgrades from v3:
 *   - Namespace-prefixed DOM IDs (supports multiple embeds per page)
 *   - Prerender integration (acquires pre-warmed iframe if available)
 *   - Color scheme flash prevention via IframeFactory
 *   - ARIA live region for loading state
 *   - EventBus integration (no more single callback)
 *   - aria-live loading region inside modal
 *   - Host page made inert while open, so focus cannot slip behind the modal
 */

// Strip the standalone eager loading path from the CDN build.
declare const __MG_CDN__: boolean;

import { watchFrame } from "../core/frame.js";
import { bookingSrc, createIframe } from "../utils/iframe-factory.js";
import { domCache } from "../utils/dom-cache.js";
import { errorHandler } from "../utils/error-handler.js";
import type { EventBus } from "../core/event-bus.js";
import type { PrerenderManager } from "../core/prerender.js";
import type { NamespaceConfig } from "../types/index.js";
import { holdFocusInModal, ModalFocusHandle } from "../../utils/modal-focus.js";

// Visibility flips after the fade on close; on open it must flip at once,
// otherwise the close button is still hidden when it is asked to take focus.
const MODAL_CLOSE_TRANSITION = "visibility 0s linear 0.1s, opacity 0.3s ease";
const MODAL_OPEN_TRANSITION = "opacity 0.3s ease";

export class ModalManager {
  protected readonly ns: string;
  protected readonly bus: EventBus;
  protected readonly prerender: PrerenderManager | null;
  protected readonly config: NamespaceConfig;

  protected focusHandle: ModalFocusHandle | null = null;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  protected currentLink: string | null = null;
  private currentColorSchemeHandle: { stop(): void } | null = null;
  private loadTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private clearTimer?: number;
  private stopWatching?: () => void;
  private previousOverflow = "";
  private completed = false;
  private createdAt = 0;
  private warmed = false;

  /** Explicit preload and normal open share a single connected document. */
  prepare(link: string): void {
    if (!this.isOpen() && !this.config.disableModal) {
      this.initialize();
      this.mount(link, {}, true);
    }
  }

  private discard(): void {
    window.clearTimeout(this.clearTimer);
    this.stopWatching?.();
    this.stopWatching = undefined;
    const el = this.contentEl();
    if (el) el.textContent = "";
    this.currentLink = null;
  }

  private expire(): void {
    const options = this.config.prerender;
    const ttl = options && options.fullReloadTTL !== undefined ? options.fullReloadTTL : 900000;
    const delay = options === false || this.completed ? 300 : Math.max(0, this.createdAt + ttl - Date.now());
    this.clearTimer = window.setTimeout(() => { if (!this.isOpen()) this.discard(); }, delay);
  }

  private mount(link: string, params: Record<string,string>, warm: boolean): void {
    const content = this.contentEl();
    if (!content) return;
    window.clearTimeout(this.clearTimer);
    const existing = content.querySelector("iframe");
    const src = bookingSrc(link, this.config, params);
    if (this.config.prerender !== false && !this.completed && this.currentLink === link && existing?.src === src) {
      if (warm) this.expire();
      else if (!this.isOpen()) {
        this.openModal();
        if (!this.warmed) this.bus.emit("bookerReopened", {link});
        this.warmed = false;
        existing.contentWindow?.postMessage({ event: "meetergo:resume" }, new URL(src).origin);
      }
      return;
    }
    if (existing) this.bus.emit("bookerReloaded", { link });
    this.discard();
    this.completed = false;
    this.createdAt = Date.now();
    this.warmed = warm;
    this.currentLink = link;
    this.showSkeleton();
    errorHandler.announce("Loading booking calendar…");
    this.bus.emit("modal_loading", {});
    const {iframe} = createIframe({ ...this.config, link, ns: this.ns, extraParams: params, skipColorSchemeSync: true });
    iframe.name = "meetergo-embedded-modal";
    iframe.setAttribute("loading", "eager");
    iframe.style.height = "100%";
    iframe.style.minHeight = "0";
    content.appendChild(iframe);
    this.stopWatching = watchFrame(iframe, this.config, this.bus, () => {
      this.hideSkeleton();
    }, () => {
      this.completed = true;
      if (!this.isOpen()) this.discard();
    });
    if (warm) this.expire();
    else this.openModal();
  }

  constructor(ns: string, bus: EventBus, config: NamespaceConfig, prerender: PrerenderManager | null) {
    this.ns = ns;
    this.bus = bus;
    this.config = config;
    this.prerender = prerender;
  }

  /** Create the modal DOM once (idempotent). */
  initialize(): void {
    if (this.chromeRoot()) return;
    this.createModalElements();
    this.setupKeyboardHandler();
  }

  /** Open modal with a booking link. */
  openWithLink(link: string, extraParams: Record<string, string> = {}): void {
    if (this.config.disableModal) return;

    this.initialize();

    if (typeof __MG_CDN__ !== "undefined" || this.config.loading === "intent") {
      this.mount(link, extraParams, false);
      return;
    }
    window.clearTimeout(this.clearTimer);
    // Smart reuse: same link already loaded → just show, fire bookerReopened
    if (this.currentLink === link && !this.isOpen()) {
      const modalContent = this.contentEl();
      const existingIframe = modalContent?.querySelector("iframe");
      if (existingIframe) {
        this.openModal();
        this.bus.emit("bookerReopened", { link });
        return;
      }
    }

    // Different link while modal has an iframe → fire bookerReloaded
    if (this.currentLink && this.currentLink !== link) {
      this.bus.emit("bookerReloaded", { link });
    }

    this.currentLink = link;
    this.bus.emit("modalOpened", { link });
    errorHandler.announce("Loading booking calendar…");

    this.bus.emit("modal_loading", {});

    const modalContent = this.contentEl();
    if (!modalContent) return;

    modalContent.innerHTML = "";
    this.showSkeleton();

    // Try to acquire a prerendered iframe first
    let iframe: HTMLIFrameElement | null = null;
    let colorSchemeHandle: { stop(): void } | null = null;

    if (this.prerender) {
      iframe = this.prerender.acquire(link, extraParams);
    }

    if (iframe) {
      // Use pre-warmed iframe — just reveal it
      iframe.style.visibility = "visible";
    } else {
      // Create fresh iframe
      const result = createIframe({
        link,
        ns: this.ns,
        extraParams,
        prefill: this.config.prefill,
        forwardQueryParams: this.config.forwardQueryParams,
        origin: this.config.origin ?? "*",
        height: "700px",
        uiDebug: this.config.uiDebug,
        iframeAttrs: this.config.iframeAttrs,
      });
      iframe = result.iframe;
      colorSchemeHandle = result.colorSchemeHandle;
    }

    // Mark the iframe so routing forms inside it don't re-trigger open-modal
    iframe.name = "meetergo-embedded-modal";

    this.currentColorSchemeHandle = colorSchemeHandle;

    // Fill the content container fully
    Object.assign(iframe.style, {
      width: "100%",
      height: "100%",
      border: "none",
    });

    // linkFailed timeout — fire if iframe doesn't load within 15s
    this.clearLoadTimeout();
    this.loadTimeoutId = setTimeout(() => {
      this.hideSkeleton();
      this.bus.emit("linkFailed", { code: 0, msg: "Booking calendar failed to load", url: link });
    }, 15000);

    iframe.addEventListener("load", () => {
      this.clearLoadTimeout();
      this.hideSkeleton();
      errorHandler.announce("Booking calendar loaded.");
      this.bus.emit("linkReady", {});
    }, { once: true });

    iframe.addEventListener("error", () => {
      this.clearLoadTimeout();
      this.hideSkeleton();
      this.bus.emit("linkFailed", { code: 0, msg: "Booking calendar failed to load", url: link });
    }, { once: true });

    modalContent.appendChild(iframe);
    this.openModal();
  }

  openModal(): void {
    const modal = this.chromeRoot();
    if (!modal) return;

    if (!this.isOpen()) this.previousOverflow = document.body.style.overflow;
    if (this.config.loading === "intent") modal.removeAttribute("inert");
    this.showChrome(modal);
    document.body.style.overflow = "hidden";

    // Move focus into the modal and keep the host page out of the tab order
    if (!this.focusHandle) {
      this.focusHandle = this.holdFocus(modal);
    }

    this.bus.emit("modalOpened", { link: this.currentLink ?? "" });
  }

  closeModal(preserveContent = false): void {
    const modal = this.chromeRoot();
    if (!modal) return;

    if (!this.isOpen()) return;
    this.clearLoadTimeout();
    this.hideChrome(modal);
    document.body.style.overflow = this.previousOverflow;
    if (this.config.loading !== "intent") this.hideSkeleton();
    if (this.config.loading === "intent") modal.setAttribute("inert", "");

    // Return prerendered iframe to parking
    if (this.prerender && this.currentLink) {
      const iframe = this.contentEl()?.querySelector("iframe") as HTMLIFrameElement | null;
      if (iframe) {
        this.prerender.release(this.currentLink);
      }
    }

    // Stop color scheme sync
    this.currentColorSchemeHandle?.stop();
    this.currentColorSchemeHandle = null;

    if (this.config.loading === "intent") {
      this.expire();
    } else if (!preserveContent) {
      this.clearTimer = window.setTimeout(() => {
        const content = this.contentEl();
        if (content) content.innerHTML = "";
      }, 300);
    }

    // Give the host page back and return focus to whatever opened the modal
    this.focusHandle?.release();
    this.focusHandle = null;

    this.bus.emit("modalClosed", {});
    errorHandler.announce("Booking calendar closed.");
  }

  isOpen(): boolean {
    const modal = domCache.getElementById(this.modalId());
    return modal?.style.visibility === "visible";
  }

  destroy(): void {
    if (this.isOpen()) this.closeModal();
    this.keydownHandler && document.removeEventListener("keydown", this.keydownHandler);
    window.clearTimeout(this.clearTimer);
    this.stopWatching?.();
    this.removeChrome();
  }

  // ── Chrome hooks (the design-2026 modal overrides these; the booking
  //    iframe, prerender and event logic above is shared by both designs) ──

  /** Root element of the modal chrome, or null before initialize(). */
  protected chromeRoot(): HTMLElement | null {
    return domCache.getElementById(this.modalId());
  }

  /** Container the booking iframe goes into. */
  protected contentEl(): HTMLElement | null {
    return domCache.getElementById(this.contentId());
  }

  protected showChrome(modal: HTMLElement): void {
    modal.style.transition = MODAL_OPEN_TRANSITION;
    modal.style.visibility = "visible";
    modal.style.opacity = "1";
  }

  protected hideChrome(modal: HTMLElement): void {
    modal.style.transition = MODAL_CLOSE_TRANSITION;
    modal.style.visibility = "hidden";
    modal.style.opacity = "0";
  }

  protected holdFocus(modal: HTMLElement): ModalFocusHandle {
    const closeBtn = modal.querySelector(".mg-close-button") as HTMLElement | null;
    return holdFocusInModal(modal, closeBtn);
  }

  protected removeChrome(): void {
    const modal = domCache.getElementById(this.modalId());
    modal?.parentNode?.removeChild(modal);
    domCache.remove(this.modalId());
    domCache.remove(this.contentId());
  }

  protected modalId(): string   { return `mg-${this.ns}-modal`; }
  protected contentId(): string { return `mg-${this.ns}-modal-content`; }
  private spinnerId() { return `mg-${this.ns}-modal-spinner`; }

  protected showSkeleton(): void {
    const spinner = domCache.getElementById(this.spinnerId());
    if (spinner) { spinner.style.display = "inline-block"; spinner.style.visibility = "visible"; spinner.style.opacity = "1"; }
  }

  protected hideSkeleton(): void {
    const spinner = domCache.getElementById(this.spinnerId());
    if (spinner) { spinner.style.display = "none"; }
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private clearLoadTimeout(): void {
    if (this.loadTimeoutId !== null) {
      clearTimeout(this.loadTimeoutId);
      this.loadTimeoutId = null;
    }
  }

  protected createModalElements(): void {
    const modal = document.createElement("div");
    modal.id = this.modalId();
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", `${this.modalId()}-title`);
    modal.setAttribute("aria-describedby", `${this.modalId()}-desc`);

    Object.assign(modal.style, {
      zIndex: "999999",
      position: "fixed",
      transition: MODAL_CLOSE_TRANSITION,
      top: "0",
      left: "0",
      width: "100%",
      height: "100%",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      visibility: "hidden",
      opacity: "0",
      padding: "20px",
      boxSizing: "border-box",
    });

    // Overlay
    const overlay = document.createElement("div");
    Object.assign(overlay.style, {
      zIndex: "1001",
      position: "fixed",
      top: "0", left: "0",
      width: "100%", height: "100%",
      backgroundColor: "rgba(0,0,0,0.6)",
    });
    overlay.addEventListener("click", () => this.closeModal());

    // Content container
    const content = document.createElement("div");
    content.id = this.contentId();
    Object.assign(content.style, {
      zIndex: "1003",
      position: "relative",
      width: "100%",
      maxWidth: "1100px",
      height: "min(90vh, 800px)",
      backgroundColor: "transparent",
      borderRadius: "0.7rem",
      overflow: "hidden",
    });

    // Spinner
    const spinner = document.createElement("div");
    spinner.id = this.spinnerId();
    spinner.className = "mg-spinner";
    spinner.setAttribute("role", "status");
    spinner.setAttribute("aria-label", "Loading");
    spinner.style.zIndex = "1002";

    // Loading live region (inside modal, polite)
    const liveRegion = document.createElement("div");
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    Object.assign(liveRegion.style, {
      position: "absolute",
      width: "1px", height: "1px",
      overflow: "hidden",
      clip: "rect(0,0,0,0)",
    });

    // Close button — absolutely positioned in the top-right corner
    const closeBtn = document.createElement("button");
    closeBtn.className = "mg-close-button";
    closeBtn.setAttribute("aria-label", "Close booking modal");
    closeBtn.setAttribute("type", "button");
    Object.assign(closeBtn.style, {
      position: "absolute",
      top: "12px",
      right: "12px",
      zIndex: "1004",
    });
    closeBtn.innerHTML = `<svg stroke="currentColor" fill="currentColor" stroke-width="0" viewBox="0 0 512 512" height="24px" width="24px" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M289.94 256l95-95A24 24 0 00351 127l-95 95-95-95a24 24 0 00-34 34l95 95-95 95a24 24 0 1034 34l95-95 95 95a24 24 0 0034-34z"></path></svg>`;
    closeBtn.addEventListener("click", () => this.closeModal());

    // Hidden a11y title/description
    const srOnly = { position:"absolute", width:"1px", height:"1px", overflow:"hidden", clip:"rect(0,0,0,0)", whiteSpace:"nowrap" } as const;
    const title = document.createElement("h2");
    title.id = `${this.modalId()}-title`;
    title.textContent = "Meetergo Booking";
    Object.assign(title.style, srOnly);

    const desc = document.createElement("p");
    desc.id = `${this.modalId()}-desc`;
    desc.textContent = "Calendar booking interface";
    Object.assign(desc.style, srOnly);

    // Close button precedes the iframe so Tab moves from it into the booking page
    modal.append(overlay, closeBtn, content, spinner, liveRegion, title, desc);
    document.body.appendChild(modal);
  }

  private setupKeyboardHandler(): void {
    this.keydownHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && this.isOpen()) this.closeModal();
    };
    document.addEventListener("keydown", this.keydownHandler);
  }
}
