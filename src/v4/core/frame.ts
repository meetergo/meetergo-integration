import { isTrustedFrameOrigin, parseHeightFromMessage } from "../../utils/iframe-height.js";
import type { EventBus } from "./event-bus.js";
import type { NamespaceConfig } from "../types/index.js";

const frames = new WeakMap<MessageEventSource, { iframe: HTMLIFrameElement; ns: string }>();

export function frameNamespace(e: MessageEvent): string | undefined {
  const match = e.source && frames.get(e.source);
  return match && isTrustedFrameOrigin(e.origin, match.iframe) ? match.ns : undefined;
}

/** Start the timeout only when the browser is expected to navigate a lazy frame. */
export function watchFrame(
  iframe: HTMLIFrameElement,
  config: NamespaceConfig,
  bus: EventBus,
  onReveal: () => void,
  onComplete?: () => void,
) {
  const ns = config.ns ?? "default";
  const source = iframe.contentWindow;
  if (source) frames.set(source, { iframe, ns });
  let ready = false;
  let failed = false;
  let started = false;
  let fallback: HTMLAnchorElement | undefined;
  let deadline: number | undefined;
  let grace: number | undefined;
  let observer: IntersectionObserver | undefined;
  const clear = () => {
    observer?.disconnect();
    window.clearTimeout(deadline);
    window.clearTimeout(grace);
  };
  const reveal = () => {
    clear();
    fallback?.remove();
    iframe.style.opacity = "";
    onReveal();
    if (!ready) bus.emit("linkReady", {});
    ready = true;
    failed = false;
  };
  const fail = () => {
    if (failed) return;
    clear();
    failed = true;
    iframe.style.opacity = "";
    onReveal();
    const url = new URL(iframe.src);
    url.searchParams.delete("embed");
    fallback = document.createElement("a");
    fallback.href = url.href;
    fallback.target = "_blank";
    fallback.rel = "noopener noreferrer";
    const lang =
      url.searchParams.get("lang") || config.prefill?.locale || document.documentElement.lang || navigator.language;
    const text: Record<string, string> = {
      de: "Buchungsseite öffnen",
      fr: "Ouvrir la réservation",
      es: "Abrir la reserva",
      pl: "Otwórz rezerwację",
      nl: "Boekingspagina openen",
      it: "Apri pagina di prenotazione",
      pt: "Abrir página de reserva",
      tr: "Rezervasyon sayfasını aç",
      sv: "Öppna bokningssidan",
      da: "Åbn bookingsiden",
      no: "Åpne bestillingssiden",
      se: "Öppna bokningssidan",
      uk: "Відкрити сторінку бронювання",
      ru: "Открыть страницу бронирования",
    };
    fallback.textContent = text[lang.slice(0, 2)] || "Open booking page";
    fallback.style.cssText =
      "position:absolute;inset:auto 12px 12px;display:block;padding:12px;border-radius:12px;background:#fff;color:#1558be;text-align:center;z-index:2";
    iframe.parentElement?.appendChild(fallback);
    bus.emit("linkFailed", { code: 0, msg: "Booking page unavailable", url: iframe.src });
  };
  const begin = () => {
    if (!ready && !failed && deadline === undefined) deadline = window.setTimeout(fail, 15000);
  };
  const theme = window.matchMedia("(prefers-color-scheme: dark)");
  const send = () => {
    const colorScheme =
      config.colorScheme && config.colorScheme !== "auto" ? config.colorScheme : theme.matches ? "dark" : "light";
    iframe.style.setProperty("color-scheme", colorScheme);
    iframe.contentWindow?.postMessage(
      { event: "meetergo:color-scheme", payload: { colorScheme } },
      config.origin || new URL(iframe.src).origin,
    );
  };
  const load = () => {
    send();
    // Older booking pages can load without a readiness message. Keep the
    // document usable while the deadline still offers a way out if blocked.
    window.clearTimeout(grace);
    if (!ready && !failed)
      grace = window.setTimeout(() => {
        iframe.style.opacity = "";
        onReveal();
      }, 750);
  };
  const message = (e: MessageEvent) => {
    if (!source || e.source !== source || !isTrustedFrameOrigin(e.origin, iframe)) return;
    const data = e.data;
    const event = data?.event;
    if (event === "meetergo:content-ready" || event === "meetergo:ready" || parseHeightFromMessage(data)) {
      if (!ready || failed) reveal();
    } else if (event === "meetergo:link_failed" || data?.type === "meetergo:linkFailed") fail();
    else if (event === "meetergo:booking-started" && !started) {
      started = true;
      bus.emit("bookingStarted", {});
    } else if (["booking-successful", "meetergo:booking-cancelled", "meetergo:booking-rescheduled"].includes(event))
      onComplete?.();
  };
  iframe.style.opacity = "0";
  if (iframe.getAttribute("loading") === "lazy" && typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) begin();
    });
    observer.observe(iframe);
  } else begin();
  window.addEventListener("message", message);
  iframe.addEventListener("load", load);
  iframe.addEventListener("error", fail);
  theme.addEventListener?.("change", send);
  return () => {
    clear();
    fallback?.remove();
    if (source) frames.delete(source);
    window.removeEventListener("message", message);
    iframe.removeEventListener("load", load);
    iframe.removeEventListener("error", fail);
    theme.removeEventListener?.("change", send);
  };
}
