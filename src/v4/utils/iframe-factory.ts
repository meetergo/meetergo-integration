/**
 * Meetergo v4 — Iframe Factory
 *
 * Single place for creating iframes with consistent options:
 *   - URL building (params, prefill, forwardQueryParams)
 *   - Color scheme flash prevention (starts hidden, revealed on meetergo:ready)
 *   - allow="payment" + accessible name
 */

// Strip the standalone eager loading path from the CDN build.
declare const __MG_CDN__: boolean;

import type { MeetergoPrefill, NamespaceConfig } from "../types/index.js";
import { buildIframeURL, collectIframeParams } from "./url-params.js";
import { ColorSchemeManager } from "../core/color-scheme.js";
import type { ColorSchemeSyncHandle } from "../core/color-scheme.js";

export interface IframeFactoryOptions {
  /** Booking link / URL */
  link: string;
  /** Namespace for logging/naming */
  ns: string;
  /** Accessible name for the iframe (for screen readers) */
  label?: string;
  /** Additional URL params to append */
  extraParams?: Record<string, string>;
  /** Global prefill */
  prefill?: MeetergoPrefill;
  /** Forward parent-page query params */
  forwardQueryParams?: boolean | string[];
  /** Origin for postMessage security (defaults to * — override in production) */
  origin?: string;
  /** Custom width/height styles */
  width?: string;
  height?: string;
  /** Prevent color-scheme sync (e.g. for sidebar iframes already full-visible) */
  skipColorSchemeSync?: boolean;
  /** Draw a green outline for visual debugging */
  uiDebug?: boolean;
  /** Extra attributes to set on the iframe element */
  iframeAttrs?: Record<string, string>;
}

export interface IframeFactoryResult {
  iframe: HTMLIFrameElement;
  /** URL that was used as `src` */
  src: string;
  /** Stop color-scheme syncing and reveal iframe manually if needed */
  colorSchemeHandle: ColorSchemeSyncHandle | null;
}

/** Namespace options every SDK iframe gets, whichever module creates it */
export type IframeDecoration = Pick<IframeFactoryOptions, "uiDebug" | "iframeAttrs">;

/** Namespace options read live by modules that build their own iframes */
export type NamespaceIframeOptions = IframeDecoration & Pick<NamespaceConfig, "prefill" | "forwardQueryParams" | "ns" | "colorScheme" | "origin" | "loading">;

/** The src every SDK iframe for this link gets: prefill, call-site params and forwarded page params */
export function bookingSrc(link: string, options: NamespaceIframeOptions, extraParams?: Record<string, string>): string {
  const { prefill, forwardQueryParams } = options;
  return buildIframeURL(link, collectIframeParams({ prefill, extraParams, forwardQueryParams }));
}

/**
 * Attributes the SDK needs to load, size and prerender the booking page, or that
 * would break redirects and payments after a booking; iframeAttrs cannot set them
 */
const SDK_OWNED_ATTRS = new Set(["src", "srcdoc", "name", "class", "style", "loading", "sandbox"]);

export function decorateIframe(iframe: HTMLIFrameElement, { uiDebug, iframeAttrs }: IframeDecoration): void {
  for (const [key, value] of Object.entries(iframeAttrs ?? {})) {
    const name = key.toLowerCase();
    if (SDK_OWNED_ATTRS.has(name)) continue;
    // Extra permissions add to the SDK's own (payment), never replace them
    const base = name === "allow" ? iframe.getAttribute("allow") : null;
    iframe.setAttribute(key, base ? `${base}; ${value}` : value);
  }

  if (uiDebug) {
    iframe.style.outline = "2px solid #22c55e";
  }
}

export function createIframe(options: IframeFactoryOptions): IframeFactoryResult {
  const {
    link,
    ns,
    label = "Meetergo booking",
    extraParams,
    prefill,
    forwardQueryParams,
    origin = "*",
    width = "100%",
    height = "700px",
    skipColorSchemeSync = false,
    uiDebug = false,
    iframeAttrs,
  } = options;

  const src = bookingSrc(link, { prefill, forwardQueryParams }, extraParams);

  const iframe = document.createElement("iframe");
  iframe.src = src;
  iframe.name = `mg-embed-${ns}-${Math.random().toString(36).slice(2, 8)}`;
  iframe.title = label;
  iframe.setAttribute("allow", "payment");
  iframe.setAttribute("loading", "lazy");

  Object.assign(iframe.style, {
    width,
    height,
    minHeight: "400px",
    border: "none",
    display: "block",
    overflow: "hidden",
  });

  decorateIframe(iframe, { uiDebug, iframeAttrs });

  let colorSchemeHandle: ColorSchemeSyncHandle | null = null;
  if (typeof __MG_CDN__ === "undefined" && !skipColorSchemeSync) {
    colorSchemeHandle = ColorSchemeManager.forIframe(iframe, origin);
  }

  return { iframe, src, colorSchemeHandle };
}
