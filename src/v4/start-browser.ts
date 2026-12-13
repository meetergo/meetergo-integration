/**
 * Meetergo v4 — Browser Entry Point
 *
 * Async script safety: this file can execute before document.body exists.
 * All init is deferred to DOM-ready so that every module can safely access
 * document.body (PrerenderManager parking container, floating button, sidebar, etc.)
 */

import type { SDKCallable } from "./types/index.js";
import { MeetergoSDK } from "./core/sdk.js";
import { captureScriptDesign } from "./design/resolve.js";
import { captureScriptBase } from "./design/loader.js";

// <script data-meetergo-design="2026" src=".../integration.js"> — only readable while this script evaluates
if (typeof document !== "undefined") {
  captureScriptDesign(document.currentScript);
  captureScriptBase(document.currentScript);
}

export function startBrowser(loading: "intent" | "eager"): void {
  function initSDK() {
    if (typeof window === "undefined") return;

    // Guard: if the SDK is already fully loaded (not just the queue stub),
    // skip re-initialization but re-scan the DOM for any new embed elements.
    // This handles users who accidentally include the <script> tag multiple times.
    const existing = window.meetergo as SDKCallable & { q?: unknown[][]; __sdk?: MeetergoSDK };
    if (existing && typeof existing === "function" && !existing.q && existing.__sdk) {
      existing.__sdk.scanner.scan();
      return;
    }

    const sdk = new MeetergoSDK(loading);
    const callable = sdk.buildSDKCallable() as SDKCallable & { __sdk: MeetergoSDK };
    callable.__sdk = sdk;

    // Replace window.meetergo FIRST so any calls during drain route to the real SDK
    const existingQueue = existing?.q;
    window.meetergo = callable;

    // Apply v3 compat settings before queue drain
    sdk.boot();

    // Drain the queue from the loader snippet (processes init, on, modal, etc.)
    if (Array.isArray(existingQueue) && existingQueue.length > 0) {
      sdk.drainQueue(existingQueue);
    }

    // Start scanner AFTER queue drain so namespaces (e.g. floatingButton) already
    // exist when the scanner runs — avoids a destroy/recreate conflict.
    sdk.startScanner();
  }

  // Defer to DOM-ready — document.body must exist before any module can append to it
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSDK);
  } else {
    initSDK();
  }
}
