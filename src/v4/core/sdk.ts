/**
 * Meetergo v4 — Root SDK
 *
 * The `MeetergoSDK` is the top-level orchestrator:
 *   - Manages a map of MeetergoNamespace instances (one per ns key)
 *   - Exposes the callable `meetergo(method, args...)` API surface
 *   - Drains the `window.meetergo.q` queue that the loader snippet populated
 *   - Installs the global data-attribute scanner (one instance for all namespaces)
 *   - Handles v3 backwards-compatibility (window.meetergoSettings)
 */

import { isValidMeetergoOrigin } from "../../utils/iframe-height.js";
import { frameNamespace } from "./frame.js";
import { MeetergoNamespace } from "./namespace.js";
import { DataAttrScanner } from "../modules/data-attr-scanner.js";
import { errorHandler } from "../utils/error-handler.js";
import { normalizeDesign } from "../design/resolve.js";

import type {
  NamespaceConfig,
  SDKCallable,
  NamespaceHandle,
  MeetergoPrefill,
  UiConfig,
  InlineEmbedConfig,
  MeetergoEventName,
} from "../types/index.js";

export const SDK_VERSION = "4.0.0";

/** Messages the booking pages post to their parent → public SDK event. */
const BOOKING_PAGE_EVENTS = new Map<string, MeetergoEventName>([
  ["booking-successful", "bookingSuccessful"],
  ["meetergo:booking-rescheduled", "bookingRescheduled"],
  ["meetergo:booking-cancelled", "bookingCancelled"],
]);

const DEFAULT_NS = "default";

// Held by reference so the production build, which strips console calls, keeps opt-in debug output
const debugConsole = console;

export class MeetergoSDK {
  private namespaces: Map<string, MeetergoNamespace> = new Map();
  scanner: DataAttrScanner;

  constructor(private readonly loading: NamespaceConfig["loading"] = "eager") {
    this.scanner = new DataAttrScanner({
      openModal: (link, ns, prefill, design) => {
        this.getOrCreate(ns).openModal(link, prefill, normalizeDesign(design));
      },
      removeInline: (el) => {
        for (const ns of this.namespaces.values()) ns.removeInline(el);
      },
      openSidebar: (ns, link, trigger) => {
        this.getOrCreate(ns).triggerSidebar(link, trigger);
      },
      embedInline: (link, container, ns, prefill) => {
        const align = container.getAttribute("data-align") as "left" | "center" | "right" | null;
        this.getOrCreate(ns).inline({ link, elementOrSelector: container, prefill, ...(align && { alignment: align }) });
      },
    });
  }

  /**
   * Apply v3 backwards-compat settings if present.
   * Called before queue drain so legacy settings don't override queued init calls.
   */
  boot(): void {
    if (typeof window !== "undefined" && window.meetergoSettings) {
      this.initNamespace({ ns: DEFAULT_NS, ...window.meetergoSettings });
    }
  }

  /**
   * Start the data-attribute scanner.
   * Must be called AFTER the queue is drained so that any meetergo('init', {...})
   * calls (e.g. floatingButton) have already created their namespace before the
   * scanner runs — preventing a destroy/recreate cycle.
   */
  private failures = 0;
  private started = false;

  startScanner(): void {
    this.started = true;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => this.scanner.start());
    } else {
      this.scanner.start();
    }
    this.startGlobalListeners();
  }

  /**
   * Global postMessage listener for messages sent via window.top.postMessage
   * from inside iframes (e.g. routing forms that open a modal for a meeting type).
   */
  private startGlobalListeners(): void {
    window.addEventListener("message", this.onMessage);
  }

  private onMessage = (e: MessageEvent) => {
    const data = e.data as Record<string, unknown>;
    if (!data || typeof data !== "object") return;

    const lifecycleEvent = BOOKING_PAGE_EVENTS.get(data.event as string);
    if (!lifecycleEvent && data.event !== "open-modal") return;
    const owner = frameNamespace(e);
    // Standalone SDK callbacks and older hand-written meetergo iframes remain supported.
    if (this.loading === "intent" && !owner && !isValidMeetergoOrigin(e.origin) && !window.__mgInline?.(e)) return;

    // Routing form / formFirst: open a modal with the given link + params
    if (data.event === "open-modal") {
      const payload = data.data as { link?: string; params?: Record<string, string> } | undefined;
      const link = payload?.link ?? "";
      if (!link) return;
      this.getOrCreate(owner ?? DEFAULT_NS).openModal(link, payload?.params);
      return;
    }

    // Booking lifecycle inside an embedded iframe. The booking pages post
    // { event, data } to their parent; bridge it onto the typed bus so
    // subscribers fire. The message carries no namespace, so broadcast to
    // every live namespace (mirrors the single global handler v3 used for
    // meetergoSettings.onSuccess).
    if (lifecycleEvent) {
      const payload = data.data ?? {};
      for (const ns of this.namespaces.values()) {
        // Preserve legacy namespace broadcasts. Only the owning frame reports analytics.
        ns.emitBookingPageEvent(lifecycleEvent, payload, ns.id === owner);
      }
      return;
    }
  };

  /**
   * The main callable function — mirrors Cal("method", args).
   * Usage:
   *   meetergo("init", { ns: "booking", floatingButton: { link: "..." } })
   *   meetergo("modal", { calLink: "...", ns: "booking" })
   *   meetergo("on", { action: "bookingSuccessful", callback: fn, ns: "booking" })
   */
  callable = (method: string, ...args: unknown[]): void => {
    try {
      this.dispatch(method, args);
    } catch (err) {
      errorHandler.handleError({
        message: `SDK callable error in method "${method}"`,
        level: "error",
        error: err as Error,
      });
    }
  };

  /** Build the final `window.meetergo` object. */
  buildSDKCallable(): SDKCallable {
    const fn = this.callable as SDKCallable;
    fn.version = SDK_VERSION;
    fn.diagnostics = () => {
      const scripts = document.querySelectorAll('script[src*="/integration.js"],script[src*="/inline.js"]').length;
      return { scripts, duplicates: scripts > 1, namespaces: this.namespaces.size,
        failures: this.failures,
        unbound: document.querySelectorAll(".meetergo-iframe:not([data-mg-bound]),[data-meetergo-link]:not([data-mg-bound])").length };
    };
    fn.ns = this.buildNsProxy();

    // Direct method shorthands so meetergo.init(...) works in addition to meetergo("init", ...)
    fn.init       = (config?: unknown)  => this.callable("init",       config);
    fn.modal      = (opts?: unknown)    => this.callable("modal",      opts);
    fn.openModal  = (opts?: unknown)    => this.callable("openModal",  opts);
    fn.closeModal = (opts?: unknown)    => this.callable("closeModal", opts);
    fn.inline     = (opts?: unknown)    => this.callable("inline",     opts);
    fn.on         = (opts?: unknown)    => this.callable("on",         opts);
    fn.off        = (opts?: unknown)    => this.callable("off",        opts);
    fn.once       = (opts?: unknown)    => this.callable("once",       opts);
    fn.ui         = (opts?: unknown)    => this.callable("ui",         opts);
    fn.prerender  = (opts?: unknown)    => this.callable("prerender",  opts);
    fn.setPrefill = (opts?: unknown)    => this.callable("setPrefill", opts);
    fn.destroy    = (opts?: unknown)    => this.callable("destroy",    opts);

    return fn;
  }

  /** Drain the pre-load queue (`window.meetergo.q`). */
  drainQueue(queue: unknown[][]): void {
    for (const call of queue) {
      const [method, ...args] = call as [string, ...unknown[]];
      try {
        this.dispatch(method, args);
      } catch (err) {
        errorHandler.handleError({
          message: `Error draining queue call "${method}"`,
          level: "warning",
          error: err as Error,
        });
      }
    }
  }

  destroy(): void {
    window.removeEventListener("message", this.onMessage);
    this.scanner.stop();
    for (const ns of this.namespaces.values()) ns.destroy();
    this.namespaces.clear();
  }

  // ── Dispatch ──────────────────────────────────────────────────────────────

  private dispatch(method: string, args: unknown[]): void {
    this.logCall(method, args);
    switch (method) {
      case "init": {
        const config = (args[0] ?? {}) as NamespaceConfig;
        const nsId = config.ns ?? DEFAULT_NS;
        this.initNamespace({ ...config, ns: nsId });
        if (this.started && !this.scanner.active) this.startScanner();
        break;
      }

      case "modal": {
        const opts = (args[0] ?? {}) as { calLink?: string; link?: string; ns?: string; params?: Record<string, string> };
        const link = opts.calLink ?? opts.link ?? "";
        const ns = this.getOrCreate(opts.ns ?? DEFAULT_NS);
        ns.openModal(link, opts.params);
        break;
      }

      case "closeModal": {
        const opts = (args[0] ?? {}) as { ns?: string };
        this.getOrCreate(opts.ns ?? DEFAULT_NS).closeModal();
        break;
      }

      case "openModal": {
        const opts = (args[0] ?? {}) as { link?: string; ns?: string; params?: Record<string, string> };
        this.getOrCreate(opts.ns ?? DEFAULT_NS).openModal(opts.link ?? "", opts.params);
        break;
      }

      case "inline": {
        const opts = (args[0] ?? {}) as InlineEmbedConfig & { ns?: string };
        const { ns: nsId, ...inlineCfg } = opts;
        this.getOrCreate(nsId ?? DEFAULT_NS).inline(inlineCfg);
        break;
      }

      case "prerender":
      case "preload": {
        const opts = (args[0] ?? {}) as { calLink?: string; link?: string; ns?: string };
        const link = opts.calLink ?? opts.link ?? "";
        this.getOrCreate(opts.ns ?? DEFAULT_NS).warmUp(link);
        break;
      }

      case "on": {
        const opts = (args[0] ?? {}) as { action: string; callback: (...a: unknown[]) => void; ns?: string };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.getOrCreate(opts.ns ?? DEFAULT_NS).on(opts.action as any, opts.callback as any);
        break;
      }

      case "off": {
        const opts = (args[0] ?? {}) as { action: string; callback: (...a: unknown[]) => void; ns?: string };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.getOrCreate(opts.ns ?? DEFAULT_NS).off(opts.action as any, opts.callback as any);
        break;
      }

      case "once": {
        const opts = (args[0] ?? {}) as { action: string; callback: (...a: unknown[]) => void; ns?: string };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.getOrCreate(opts.ns ?? DEFAULT_NS).once(opts.action as any, opts.callback as any);
        break;
      }

      case "ui": {
        const opts = (args[0] ?? {}) as UiConfig & { ns?: string };
        const { ns: nsId, ...uiCfg } = opts;
        this.getOrCreate(nsId ?? DEFAULT_NS).ui(uiCfg);
        break;
      }

      case "setPrefill": {
        const opts = (args[0] ?? {}) as MeetergoPrefill & { ns?: string };
        const { ns: nsId, ...prefill } = opts;
        this.getOrCreate(nsId ?? DEFAULT_NS).setPrefill(prefill as MeetergoPrefill);
        break;
      }

      case "destroy": {
        const opts = (args[0] ?? {}) as { ns?: string };
        if (opts.ns) {
          this.namespaces.get(opts.ns)?.destroy();
          this.namespaces.delete(opts.ns);
        } else {
          this.destroy();
        }
        break;
      }

      default:
        errorHandler.handleError({ message: `Unknown SDK method: "${method}"`, level: "warning" });
    }
  }

  // ── Namespace helpers ─────────────────────────────────────────────────────

  private initNamespace(config: NamespaceConfig): MeetergoNamespace {
    const id = config.ns ?? DEFAULT_NS;
    const previous = this.namespaces.get(id);
    previous?.destroy();
    const ns = new MeetergoNamespace(id, { ...config, loading: this.loading });
    ns.on("linkFailed", () => { this.failures++; });
    this.namespaces.set(id, ns);
    if (previous && this.scanner.active) this.scanner.scan();
    return ns;
  }

  /** `debug: true` on a namespace logs every SDK call made for it */
  private logCall(method: string, args: unknown[]): void {
    const opts = (args[0] ?? {}) as { ns?: string; debug?: boolean };
    const id = opts.ns ?? DEFAULT_NS;
    const enabled = method === "init" ? opts.debug === true : this.namespaces.get(id)?.debug === true;
    if (enabled) debugConsole.debug(`[Meetergo:${id}]`, method, ...args);
  }

  private getOrCreate(id: string): MeetergoNamespace {
    if (!this.namespaces.has(id)) {
      return this.initNamespace({ ns: id });
    }
    return this.namespaces.get(id)!;
  }

  private buildNsProxy(): Record<string, NamespaceHandle> {
    return new Proxy({} as Record<string, NamespaceHandle>, {
      get: (_, key: string) => {
        return this.getOrCreate(key).toHandle();
      },
    });
  }
}
