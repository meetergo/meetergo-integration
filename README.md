# meetergo Integration Library

**Embed meetergo scheduling into any website — modals, sidebars, inline iframes, floating buttons, and video widgets.**

[![Version](https://img.shields.io/badge/version-v4.0-blue.svg)](https://github.com/meetergo/meetergo-integration)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6.svg)](https://www.typescriptlang.org/)
[![AWS CDN](https://img.shields.io/badge/AWS-CDN%20Ready-orange.svg)](https://aws.amazon.com/cloudfront/)

## Quick Start

Paste the loader snippet into `<head>` — that's it:

```html
<script>
  (function(w,d,s,u){
    w.meetergo = w.meetergo || function(){ (w.meetergo.q = w.meetergo.q || []).push(arguments); };
    w.meetergo.version = '4';
    var e = d.createElement(s); e.async = 1; e.src = u;
    d.head.appendChild(e);
  })(window, document, 'script', 'https://cdn.meetergo.com/v4/integration.js');

  meetergo('init', {
    onBookingSuccessful: function(data) {
      console.log('Booking confirmed!', data);
    }
  });
</script>
```

## What's New in v4

- **Queue-based API** — `meetergo('init', {...})` replaces `window.meetergoSettings`. Calls made before the script loads are automatically queued and replayed.
- **Namespace isolation** — run multiple independent embeds on one page, each with its own modal, sidebar, and event bus.
- **Zero-JS data attribute API** — bind any element with `data-meetergo-link` without writing JavaScript.
- **Prerendering** — warm up iframes before the user clicks for instant-open modals.
- **Full event bus** — subscribe to any SDK event with `meetergo('on', {...})`.
- **v3 backwards compatible** — existing `class="meetergo-modal-button"` buttons and `window.meetergoSettings` continue to work.

---

## Integration Methods

### Inline Embed

Add `class="meetergo-iframe"` and `data-src` to any element:

```html
<div
  class="meetergo-iframe"
  data-src="https://cal.meetergo.com/your-booking-link"
  data-meetergo-height="min(700px,85vh)">
</div>
```

Optional attributes:
- `data-align="left|center|right"` — horizontal alignment
- `data-meetergo-prefill-email`, `data-meetergo-prefill-name`, etc. — pre-fill fields

### Lightweight inline embed

For a page that only needs an inline booking, use this complete snippet.
The optional height hint is replaced when the booking page reports its size.
A routing form that requests a modal loads the full SDK on demand. Use
`integration.js` for direct API calls, namespaces and widget configuration.

```html
<div class="meetergo-iframe" data-meetergo-lite
     data-src="https://cal.meetergo.com/your-booking-link"
     data-meetergo-height="min(700px,85vh)"
     style="min-height:var(--mg-reserved-height,0);--mg-reserved-height:min(700px,85vh)">
  <a data-meetergo-fallback href="https://cal.meetergo.com/your-booking-link">Book a meeting</a>
</div>
<script defer src="https://cdn.meetergo.com/v4/inline.js"></script>
```

### Modal (Popup)

**Data attribute (no JS):**
```html
<button data-meetergo-link="https://cal.meetergo.com/your-booking-link">
  Book Now
</button>
```

**JavaScript API:**
```js
meetergo('modal', { link: 'https://cal.meetergo.com/your-booking-link' });
```

**v3 backwards compatible (still works):**
```html
<button class="meetergo-modal-button" link="https://cal.meetergo.com/your-booking-link">
  Book Now
</button>
```

### Floating Button

```js
meetergo('init', {
  floatingButton: {
    link: 'https://cal.meetergo.com/your-booking-link',
    text: 'Book Appointment',
    position: 'bottom-right', // top-left, top-center, top-right, middle-left, middle-right, bottom-left, bottom-center, bottom-right
    backgroundColor: '#0A64BC',
    textColor: '#FFFFFF',
    animation: 'pulse', // pulse, bounce, slide-in, none
  }
});
```

### Sidebar

```js
meetergo('init', {
  sidebar: {
    link: 'https://cal.meetergo.com/your-booking-link',
    position: 'right', // left or right
    width: '400px',
    buttonText: 'Book Appointment',
    buttonIcon: 'CalendarPlus2',
    buttonPosition: 'top-right',
    backgroundColor: '#0A64BC',
    textColor: '#FFFFFF',
  }
});
```

### Video Widget

```js
meetergo('init', {
  videoEmbed: {
    videoSrc: 'https://video.meetergo.com/your-video.m3u8',
    posterImage: 'https://video.meetergo.com/your-poster.jpg',
    bookingLink: 'https://cal.meetergo.com/your-booking-link',
    bookingCta: 'Book Now 👉',
    videoCta: 'Watch me!',
    buttonColor: '#196EF5',
    position: 'bottom-right',
    size: { width: '130px', height: '200px' },
  }
});
```

### Design 2026 (opt-in)

Every widget can render in the 2026 design: host photo, the next free time on
the button, times one click away, phone bottom sheets. Without the flag every
embed looks exactly as before ("classic" is the default).

```js
// whole namespace
meetergo('init', { design: '2026', floatingButton: { link: '…', text: 'Termin buchen' } });

// one widget (wins over the namespace); the modal uses ui.design
meetergo('init', { floatingButton: { link: '…', design: '2026' }, ui: { design: '2026' } });
```

```html
<!-- script tag or a single button -->
<script async src="https://cdn.meetergo.com/v4/integration.js" data-meetergo-design="2026"></script>
<button data-meetergo-link="…" data-meetergo-design="2026">Termin buchen</button>
```

Options read only in design 2026: `showNextSlot` (default `true`), `avatar`
(`"host"` default, an image URL, or `false`), `subline` (override text) and, on
`videoEmbed`, `captionsSrc` (WebVTT). Host, meeting type and next times come
from `GET <booking origin>/api/embed/link-card?link=&tz=&lang=`, fetched lazily
(idle, hover, focus or visibility), and shared for one minute per link, language and time zone.
If the request fails the widgets render without a photo or times. Default copy follows
`prefill.locale`, then `<html lang>`, then the browser (de, en, fr, es, pl).
Clicking a time opens the booking page with `?<slotParam>=<ISO start>` (merged
with the link's own params) when the link card names a `slotParam`. When it is
`null` (the booking page cannot preselect a slot), clicking a time opens the
plain booking link, and the visitor picks the time again there.

Set `matchWebsite: true` on a 2026 widget to pick up the website's styling
and the visitor's light or dark preference. Mark your preferred button with
`data-meetergo-style` to select its font, background and corner radius.
Existing widgets keep their original appearance by default.

The design and video scripts load only when needed. If the design fails to
load, the classic widget takes over. A failed video script falls back to a
floating booking button.

### Testing and release

Run `npm test -- --runInBand`, `npm run build` and `npm run build-v4`, then
`npm run test:browser` with Playwright and its Chromium, Firefox and WebKit
browsers installed. Set `PLAYWRIGHT_CORE` to the Playwright module path if
it lives outside this project. The build checks gzip size limits.

Publish the SDK before enabling snippets that reference `inline.js` in the
dashboard. `scripts/deploy-cdn.sh` uploads and verifies hashed design and
video dependencies first, snapshots existing entry points, then updates and
verifies the rolling v4 and v5 scripts. Use
`scripts/deploy-cdn.sh --rollback <timestamp>` to restore them. On the first
release of the lightweight script, rollback leaves that new URL available
for sites already using it. The legacy S3 scripts stay frozen.

### Prefill

Pass user data to pre-fill booking forms:

```js
meetergo('init', {
  prefill: {
    email: 'jane@example.com',
    firstname: 'Jane',
    lastname: 'Smith',
    phone: '+49123456789',
  }
});
```

Or via data attributes on modal triggers:

```html
<button
  data-meetergo-link="https://cal.meetergo.com/your-booking-link"
  data-meetergo-prefill-email="jane@example.com"
  data-meetergo-prefill-name="Jane Smith">
  Book Now
</button>
```

### Per-element JSON Config

Pass any extra URL params (theme, layout, etc.) as a JSON attribute:

```html
<button
  data-meetergo-link="https://cal.meetergo.com/your-booking-link"
  data-meetergo-config='{"theme":"dark","layout":"month_view"}'>
  Book Now
</button>
```

### Form Listeners

Auto-open modal when a form is submitted:

```js
meetergo('init', {
  formListeners: [
    {
      formId: 'contact-form',
      link: 'https://cal.meetergo.com/your-booking-link',
    }
  ]
});
```

---

## Events

Subscribe to SDK events:

```js
meetergo('on', {
  action: 'bookingSuccessful',
  callback: function(envelope) {
    console.log('Booked!', envelope.data);
  }
});
```

Available events:

| Event | Fired when |
|---|---|
| `linkReady` | The booking page signalled readiness or sent a valid height |
| `linkFailed` | Iframe failed to load (timeout or error) |
| `bookingSuccessful` | A booking was completed. It may still need double opt-in or host confirmation (see `bookingType`) |
| `bookingCancelled` | The booker cancelled on a cancellation page framed in your site. Data: `{ appointmentId }`, one event per cancelled date. On a group meeting it means this booker gave up their seat, and the meeting may continue for others |
| `bookingRescheduled` | The booker rescheduled on a reschedule page framed in your site. Data: `{ appointmentId, previousAppointmentId, startTime }`. The ids differ when a group booker moved to another appointment |
| `modalOpened` | Modal opened |
| `modalClosed` | Modal closed |
| `bookingStarted` | First interaction with the embedded form or calendar, once per document |
| `bookerViewed` | Booking page scrolled into view (inline) |
| `bookerReopened` | Same-link modal shown again without reload |
| `bookerReloaded` | Modal opened with a different link |
| `sidebarOpened` | Sidebar opened |
| `sidebarClosed` | Sidebar closed |
| `videoPlay` | Video started playing |
| `videoPause` | Video paused |
| `videoExpanded` | Video widget expanded |
| `videoMinimized` | Video widget minimized |

Booking events (`bookingSuccessful`, `bookingRescheduled`, `bookingCancelled`) reach every namespace on the page, because the booking page's message names none.

> **Browser events only reach a page that frames the booking page.** Reschedule and cancellation links from emails open as their own page, so `bookingRescheduled` and `bookingCancelled` cannot fire there. To follow every change to a booking, wherever it happens, use the `booking_rescheduled` and `booking_cancelled` webhooks.

Convenience callbacks in `init` config:

```js
meetergo('init', {
  onBookingSuccessful: function(data) { ... },
  onEvent: function(envelope) { ... },  // all events
});
```

---

## Namespace Isolation

Run multiple independent embed instances on one page:

```js
meetergo('init', { ns: 'sales', floatingButton: { link: '...', backgroundColor: '#dc2626' } });
meetergo('init', { ns: 'support', floatingButton: { link: '...', backgroundColor: '#059669' } });
```

Target a specific namespace from a button:

```html
<button data-meetergo-link="https://cal.meetergo.com/sales" data-meetergo-ns="sales">
  Talk to Sales
</button>
```

---

## Debugging

```js
meetergo('init', {
  debug: true,    // log all SDK calls to console
  uiDebug: true,  // draw a green outline around every iframe
});
```

Custom attributes on every iframe the SDK creates (inline, modal, prerendered modal, sidebar), e.g. for analytics or a referrer policy:

```js
meetergo('init', {
  iframeAttrs: { 'data-analytics': 'booking', referrerpolicy: 'strict-origin-when-cross-origin' }
});
```

`src`, `srcdoc`, `name`, `class`, `style`, `loading` and `sandbox` stay under the SDK's control and are ignored here; `sandbox` would block the redirect and payment popups after a booking. An `allow` value is added to the SDK's own `payment` permission.

---

## Multiple Script Tags

Loading the SDK script more than once is safe — subsequent loads skip re-initialization and just re-scan the DOM for any new embed elements added after the first load.

---

## Prerendering

Warm up a booking page before the user clicks — modal opens instantly:

```js
meetergo('prerender', { link: 'https://cal.meetergo.com/your-booking-link' });
```

On the rolling v4 and v5 CDN scripts, floating buttons and sidebars wait for
a click to load the booking document. A launcher may still fetch its photo,
next times and design assets. To defer the entire snippet, choose **Wait for
a click** in the embed editor. This keeps the markup inside a template until
activation. Sites with a consent manager can activate the snippet after consent.

The standalone SDK keeps its eager default. On the CDN, explicit `prerender`
or `preload` warms the modal in place. A closed modal can resume the same
unfinished booking for up to 15 minutes from creation. Set
`prerender.fullReloadTTL` in milliseconds to adjust that window, or
`prerender: false` to disable reuse. Changing the link or prefill or completing
the booking starts a fresh document on the next open.

If the booking page reports an error or sends no readiness signal within 15
seconds, the widget offers a direct link. For lazy inline embeds the timer
starts when the frame reaches the viewport.

### Diagnostics and analytics

Run `meetergo.diagnostics()` with the full SDK to check script count, possible
duplicates, namespace count, unbound elements and load failures. Existing
`meetergo('on', ...)` callbacks keep their payloads. For local analytics,
listen for events containing only the event name and namespace.

```js
window.addEventListener('meetergo:analytics', ({ detail }) => {
  const { event, namespace } = detail;
  // Forward these two fields to your own analytics after consent.
});
```

Events include `bookerViewed`, `modalOpened`, `sidebarOpened`, `linkReady`,
`linkFailed`, `bookingStarted` and `bookingSuccessful`. The host page decides
whether to forward them.

---

## JavaScript API Reference

```js
// Init / configure
meetergo('init', config)

// Modal
meetergo('modal', { link })
meetergo('closeModal')

// Inline embed (programmatic)
meetergo('inline', { link, elementOrSelector: '#my-container' })

// Prerender
meetergo('prerender', { link })

// Events
meetergo('on',   { action, callback })
meetergo('off',  { action, callback })
meetergo('once', { action, callback })

// Prefill
meetergo('setPrefill', { email, firstname, lastname, phone })

// Theme (live update)
meetergo('ui', { cssVars: { '--mg-brand': '#7c3aed' } })

// Destroy
meetergo('destroy')

// Direct namespace access
meetergo.ns['default'].openModal(link)
meetergo.ns['sales'].toggleSidebar()
```

---

## Theming

Override CSS variables via `ui.cssVars`:

```js
meetergo('init', {
  ui: {
    cssVars: {
      '--mg-brand':       '#7c3aed',
      '--mg-brand-hover': '#6d28d9',
    }
  }
});
```

---

## Migration from v3

v4 is backwards compatible — no immediate changes required. To adopt the new API:

**Before (v3):**
```html
<script>
  window.meetergoSettings = {
    floatingButton: { link: '...', position: 'bottom-right' },
    onSuccess: function(data) { ... },
  };
</script>
<script src="https://liv-showcase.s3.eu-central-1.amazonaws.com/browser-v3.js"></script>
```

**After (v4):**
```html
<script>
  (function(w,d,s,u){
    w.meetergo = w.meetergo || function(){ (w.meetergo.q = w.meetergo.q || []).push(arguments); };
    w.meetergo.version = '4';
    var e = d.createElement(s); e.async = 1; e.src = u;
    d.head.appendChild(e);
  })(window, document, 'script', 'https://cdn.meetergo.com/v4/integration.js');

  meetergo('init', {
    floatingButton: { link: '...', position: 'bottom-right' },
    onBookingSuccessful: function(data) { ... },
  });
</script>
```

**Inline embed attribute change:**
```html
<!-- v3 (still works) -->
<div class="meetergo-iframe" link="https://cal.meetergo.com/your-link"></div>

<!-- v4 (recommended) -->
<div class="meetergo-iframe" data-src="https://cal.meetergo.com/your-link"></div>
```

---

## Development

```bash
npm install

# Dev build (with inline sourcemaps)
npm run esbuild-v4-browser:dev

# Production build
npm run esbuild-v4-browser

# Open test page
open test-v4.html
```

The test page (`test-v4.html`) covers all embed types: inline, modal, sidebar, floating button, video widget, namespace isolation, and event logging.

---

## CDN

The canonical, always-latest build is served from Bunny. Use this URL for all
new integrations:

```html
<!-- v4 (current, canonical) -->
<script src="https://cdn.meetergo.com/v4/integration.js"></script>
```

> **Deprecated mirrors — do not use for new setups.** The old S3 URLs
> (`liv-showcase.s3.eu-central-1.amazonaws.com/browser-v2.js` / `browser-v3.js` /
> `browser-v4.js`) are legacy and are no longer the source of truth. They remain
> reachable only so existing embeds keep working. `browser-v4.js` is the same v4
> build as the canonical URL and must be kept in sync on every release until it
> is retired; `browser-v3.js`/`browser-v2.js` are the pre-v4 generation.

---

## Support

- **Issues**: [github.com/meetergo/meetergo-integration/issues](https://github.com/meetergo/meetergo-integration/issues)
- **Email**: integration@meetergo.com

---

**Made with ❤️ by the meetergo Team**
