/**
 * Meetergo Embed SDK v4 - Type Definitions
 *
 * All public types, interfaces, and discriminated unions for the v4 SDK.
 */

// ─── Primitive Utility Types ──────────────────────────────────────────────────

export type Position =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "middle-center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type SidebarPosition = "left" | "right";
export type ButtonAnimation = "pulse" | "bounce" | "slide-in" | "none";
export type ColorScheme = "light" | "dark" | "auto";
export type IframeAlignment = "left" | "center" | "right";
export type EmbedLayout = "modal" | "sidebar" | "inline";
/** Widget design. "classic" is today's look and the default; "2026" is the redesign. */
export type WidgetDesign = "2026" | "classic";
/** Host photo in design 2026: the booking page's host, a custom image URL, or none. */
export type AvatarSetting = "host" | false | string;

/** Options read only by the 2026 design (ignored by "classic"). */
export interface Design2026Options {
  /** Match an existing website CTA when one is available. */
  matchWebsite?: boolean;
  /** Design for this widget; wins over the namespace `design`. */
  design?: WidgetDesign;
  /** Show the next free time and times from the booking page (default true). */
  showNextSlot?: boolean;
  /** Host photo: "host" (default), an image URL, or false. */
  avatar?: AvatarSetting;
  /** Override the sub-line text under the label. */
  subline?: string;
}

// ─── Prefill ──────────────────────────────────────────────────────────────────

export interface MeetergoPrefill {
  firstname?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  message?: string;
  timezone?: string;
  locale?: string;
  /** Allow arbitrary custom fields */
  [key: string]: string | undefined;
}

// ─── Booking Data ─────────────────────────────────────────────────────────────

export interface BookingSuccessfulData {
  appointmentId?: string;
  secret?: string;
  attendeeEmail?: string;
  bookingType?: "doubleOptIn" | "requireHostConfirmation";
  provisionalBookingId?: string;
  redirectUrl?: string;
  recurringSeriesId?: string;
  recurringOccurrences?: number;
  appointmentIds?: string[];
  bundleId?: string;
  isBundleBooking?: boolean;
  /**
   * Unless the meeting type turns off passing event details: `event_type_name`,
   * `event_type_uuid`, `event_start_time`, `event_end_time`, `assigned_to`,
   * `invitee_*` and one `answer_<n>` per form answer.
   */
  [eventDetail: string]: unknown;
}

// ─── Theme / CSS Variables ───────────────────────────────────────────────────

export interface ThemeTokens {
  "--mg-brand"?: string;
  "--mg-brand-hover"?: string;
  "--mg-brand-text"?: string;
  "--mg-bg"?: string;
  "--mg-bg-overlay"?: string;
  "--mg-text"?: string;
  "--mg-text-muted"?: string;
  "--mg-radius"?: string;
  "--mg-font"?: string;
  "--mg-shadow"?: string;
  "--mg-border"?: string;
  /** Allow arbitrary CSS variables */
  [key: string]: string | undefined;
}

export interface PerThemeTokens {
  light?: ThemeTokens;
  dark?: ThemeTokens;
}

// ─── UI Config (live updatable) ───────────────────────────────────────────────

export interface UiConfig {
  theme?: ColorScheme;
  cssVars?: ThemeTokens;
  cssVarsPerTheme?: PerThemeTokens;
  /** Remove the event type detail panel */
  hideEventTypeDetails?: boolean;
  /** Background for the booker body */
  bodyBackground?: string;
  /** Booking modal design; wins over the namespace `design`. */
  design?: WidgetDesign;
}

// ─── Events (V2, discriminated unions) ───────────────────────────────────────

export interface MeetergoEventEnvelope<T = unknown> {
  event: string;
  namespace: string;
  data: T;
  ts: number;
}

export interface LinkReadyEvent extends MeetergoEventEnvelope<Record<string, never>> {
  event: "linkReady";
}

export interface LinkFailedEvent
  extends MeetergoEventEnvelope<{ code: number; msg: string; url: string }> {
  event: "linkFailed";
}

export interface BookingSuccessfulEvent extends MeetergoEventEnvelope<BookingSuccessfulData> {
  event: "bookingSuccessful";
}

export interface BookingCancelledEvent
  extends MeetergoEventEnvelope<{ appointmentId: string }> {
  event: "bookingCancelled";
}

export interface BookingRescheduledEvent
  extends MeetergoEventEnvelope<{
    appointmentId: string;
    /** Differs from `appointmentId` when a group booker moved to another appointment. */
    previousAppointmentId: string;
    startTime: string;
  }> {
  event: "bookingRescheduled";
}

export interface ModalOpenedEvent extends MeetergoEventEnvelope<{ link: string }> {
  event: "modalOpened";
}

export interface ModalClosedEvent extends MeetergoEventEnvelope<Record<string, never>> {
  event: "modalClosed";
}

export interface SidebarOpenedEvent extends MeetergoEventEnvelope<{ position: SidebarPosition }> {
  event: "sidebarOpened";
}

export interface SidebarClosedEvent extends MeetergoEventEnvelope<{ position: SidebarPosition }> {
  event: "sidebarClosed";
}

export interface VideoPlayEvent extends MeetergoEventEnvelope<{ videoId: string }> {
  event: "videoPlay";
}

export interface VideoPauseEvent extends MeetergoEventEnvelope<{ videoId: string }> {
  event: "videoPause";
}

export interface VideoExpandedEvent extends MeetergoEventEnvelope<{ videoId: string }> {
  event: "videoExpanded";
}

export interface VideoMinimizedEvent extends MeetergoEventEnvelope<{ videoId: string }> {
  event: "videoMinimized";
}

export interface BookerViewedEvent
  extends MeetergoEventEnvelope<{ link: string; slotsLoaded: boolean }> {
  event: "bookerViewed";
}

export interface BookerReopenedEvent extends MeetergoEventEnvelope<{ link: string }> {
  event: "bookerReopened";
}

export interface BookerReloadedEvent extends MeetergoEventEnvelope<{ link: string }> {
  event: "bookerReloaded";
}

/** Union of all strongly-typed events */
export interface BookingStartedEvent extends MeetergoEventEnvelope<Record<string, never>> {
  event: "bookingStarted";
}

export type MeetergoEvent =
  | BookingStartedEvent
  | LinkReadyEvent
  | LinkFailedEvent
  | BookingSuccessfulEvent
  | BookingCancelledEvent
  | BookingRescheduledEvent
  | ModalOpenedEvent
  | ModalClosedEvent
  | SidebarOpenedEvent
  | SidebarClosedEvent
  | VideoPlayEvent
  | VideoPauseEvent
  | VideoExpandedEvent
  | VideoMinimizedEvent
  | BookerViewedEvent
  | BookerReopenedEvent
  | BookerReloadedEvent;

export type MeetergoEventName = MeetergoEvent["event"];

/** Wildcard event handler receives the full envelope */
export type WildcardHandler = (envelope: MeetergoEventEnvelope) => void;

export type EventHandler<E extends MeetergoEvent = MeetergoEvent> = (event: E) => void;

// ─── Component Configs ────────────────────────────────────────────────────────

export interface FloatingButtonConfig extends Design2026Options {
  link: string;
  position?: Position;
  text?: string;
  backgroundColor?: string;
  textColor?: string;
  icon?: string;
  animation?: ButtonAnimation;
  /** Stable DOM id for the button element */
  domId?: string;
}

export interface SidebarConfig extends Design2026Options {
  link: string;
  position?: SidebarPosition;
  width?: string;
  buttonText?: string;
  buttonIcon?: string;
  buttonPosition?: Position;
  backgroundColor?: string;
  textColor?: string;
}

export interface VideoEmbedConfig extends Design2026Options {
  /** WebVTT captions shown in the expanded video card (design 2026 only). */
  captionsSrc?: string;
  videoSrc: string;
  posterImage?: string;
  bookingLink: string;
  bookingCta?: string;
  bookingCtaColor?: string;
  videoCta?: string;
  isRound?: boolean;
  buttonColor?: string;
  offset?: string;
  size?: { width?: string; height?: string };
  position?: Position;
}

export interface FormListener {
  link: string;
  formId?: string;
}

export interface InlineEmbedConfig {
  link: string;
  /** Selector or element to embed the iframe inside */
  elementOrSelector: string | HTMLElement;
  alignment?: IframeAlignment;
  prefill?: MeetergoPrefill;
  ui?: UiConfig;
}

// ─── Prerender Config ─────────────────────────────────────────────────────────

export interface PrerenderConfig {
  /** Milliseconds before slot data is considered stale (default: 60000) */
  slotStaleTTL?: number;
  /** Milliseconds before the full iframe is force-reloaded (default: 900000) */
  fullReloadTTL?: number;
}

// ─── Namespace Config ─────────────────────────────────────────────────────────

export interface NamespaceConfig {
  /** CDN defaults to on-demand booking documents. Eager preserves the standalone SDK contract. */
  loading?: "intent" | "eager";
  /**
   * Namespace identifier. Multiple namespaces can coexist on one page.
   * Defaults to "default".
   */
  ns?: string;

  /** Base URL for the meetergo booking app */
  origin?: string;

  /**
   * Design of every widget in this namespace: "classic" (default, today's
   * look) or "2026". Per-widget `design` (and `ui.design` for the modal) wins.
   * Also settable with data-meetergo-design="2026" on the script tag.
   */
  design?: WidgetDesign;

  /** Global prefill for all embeds in this namespace */
  prefill?: MeetergoPrefill;

  /**
   * Forward parent-page query params to booking iframes.
   *
   *   - unset      → forward every param (except reserved booking params),
   *                  matching the pre-v4 default so attribution keeps working
   *   - `true`     → forward every param (except reserved booking params)
   *   - `string[]` → forward only the listed params
   *   - `false`    → forward nothing
   */
  forwardQueryParams?: boolean | string[];

  /** Floating button configuration */
  floatingButton?: FloatingButtonConfig;

  /** Sidebar configuration */
  sidebar?: SidebarConfig;

  /** Video embed configuration */
  videoEmbed?: VideoEmbedConfig;

  /** Form listeners */
  formListeners?: FormListener[];

  /** Disable modal globally in this namespace */
  disableModal?: boolean;

  /** Default iframe height (px) */
  iframeHeight?: number;

  /** Enable auto-resize of inline iframes */
  enableAutoResize?: boolean;

  /** Default alignment for inline iframes */
  iframeAlignment?: IframeAlignment;

  /** UI / theme configuration */
  ui?: UiConfig;

  /** Prerender configuration */
  prerender?: PrerenderConfig | false;

  /** Color scheme (synced to all iframes) */
  colorScheme?: ColorScheme;

  /** Enable debug logging to console */
  debug?: boolean;

  /** Draw a green outline around all iframes for visual debugging */
  uiDebug?: boolean;

  /** Custom attributes to apply to every iframe created in this namespace */
  iframeAttrs?: Record<string, string>;

  // ── Callbacks (convenience aliases for on()) ──────────────────────────────

  /** Fires on any booking completion */
  onBookingSuccessful?: (data: BookingSuccessfulData) => void | Promise<void>;

  /** Fires on every event — same as on("*", ...) */
  onEvent?: (event: MeetergoEvent) => void | Promise<void>;

  // ── Legacy v3 compatibility ───────────────────────────────────────────────

  /** @deprecated Use onBookingSuccessful. Kept for v3 migration. */
  onSuccess?: (dataOrId: BookingSuccessfulData | string) => void | Promise<void>;
}

// ─── HLS Types ────────────────────────────────────────────────────────────────

export interface HlsInstance {
  loadSource(url: string): void;
  attachMedia(media: HTMLMediaElement): void;
  on(event: string, callback: (event: string, data: HlsEventData) => void): void;
  destroy(): void;
}

export interface HlsEventData {
  type?: string;
  details?: string;
  fatal?: boolean;
  [key: string]: unknown;
}

// ─── SDK Callable API ─────────────────────────────────────────────────────────

export type SDKMethod =
  | "init"
  | "modal"
  | "inline"
  | "floatingButton"
  | "sidebar"
  | "on"
  | "off"
  | "once"
  | "ui"
  | "prerender"
  | "closeModal"
  | "openModal"
  | "destroy";

export interface SDKCallable {
  (...args: unknown[]): void;
  /** Access named namespaces */
  ns: Record<string, NamespaceHandle>;
  diagnostics(): { scripts: number; duplicates: boolean; unbound: number; namespaces: number; failures: number };
  /** Version string */
  version: string;
  /** Internal queue (populated by loader snippet before SDK loads) */
  q?: unknown[][];
  /** Direct method shorthands — meetergo.init(...) as alternative to meetergo("init", ...) */
  init(config?: unknown): void;
  modal(opts?: unknown): void;
  openModal(opts?: unknown): void;
  closeModal(opts?: unknown): void;
  inline(opts?: unknown): void;
  on(opts?: unknown): void;
  off(opts?: unknown): void;
  once(opts?: unknown): void;
  ui(opts?: unknown): void;
  prerender(opts?: unknown): void;
  setPrefill(opts?: unknown): void;
  destroy(opts?: unknown): void;
}

/** Public handle returned for a namespace */
export interface NamespaceHandle {
  openModal(link: string, params?: Record<string, string>): void;
  closeModal(): void;
  isModalOpen(): boolean;
  toggleSidebar(position?: SidebarPosition): void;
  on<E extends MeetergoEvent>(event: E["event"] | "*", handler: EventHandler<E> | WildcardHandler): () => void;
  off<E extends MeetergoEvent>(event: E["event"] | "*", handler: EventHandler<E> | WildcardHandler): void;
  once<E extends MeetergoEvent>(event: E["event"], handler: EventHandler<E>): void;
  ui(config: UiConfig): void;
  setPrefill(data: MeetergoPrefill): void;
  destroy(): void;
}

// ─── Window augmentation ──────────────────────────────────────────────────────

declare global {
  // TypeScript < 4.4 compatibility: AbortSignal in addEventListener options
  interface AddEventListenerOptions {
    signal?: AbortSignal;
  }

  interface Window {
    __mgInline?: (e: MessageEvent) => string | undefined;
    /** v4 SDK callable */
    meetergo: SDKCallable;
    /** v3 backwards-compat settings object */
    meetergoSettings?: NamespaceConfig;
    Hls?: {
      isSupported(): boolean;
      Events: { MANIFEST_PARSED: string; ERROR: string };
      new (): HlsInstance;
    };
  }
}
