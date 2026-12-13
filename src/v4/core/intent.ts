/** A DNS/TLS hint only. Loading a booking document requires a click or explicit preload. */
export function connectOnIntent(el: HTMLElement, link: string): void {
  const hint = () => {
    for (const event of events) el.removeEventListener(event, hint);
    try {
      const connection = (navigator as Navigator & { connection?: { saveData: boolean } }).connection;
      if (connection?.saveData) return;
      const url = new URL(link);
      if (url.protocol !== "https:" || url.origin === location.origin) return;
      const existing = document.querySelectorAll<HTMLLinkElement>('link[rel="preconnect"]');
      if (Array.from(existing).some((l) => l.href === url.origin + "/")) return;
      const tag = document.createElement("link");
      tag.rel = "preconnect";
      tag.href = url.origin;
      document.head.appendChild(tag);
    } catch {
      /* Relative links don't need a connection hint. */
    }
  };
  const events = ["pointerenter", "focusin", "touchstart"];
  for (const event of events) el.addEventListener(event, hint, { passive: true });
}
