// The site's one event helper (owner-accounts.md, "Events"). It reports
// page_view, task_start, task_complete and export at the moment each happens,
// three ways at once: into window.__shipsiteEvents for the page and its tests,
// forward to any analytics platform the owner has connected (analyticsTags,
// production only, and only once that platform's script has actually loaded),
// and as one POST to /api/_site/events.
//
// Aggregate measurement (runtimePrivacy.analytics = "aggregate"): no visitor
// identifier, no sid, and nothing kept in the visitor's browser. The
// attempt_id below lives in memory for this page load only.
import rawSiteConfig from "./site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  gtm?: string;
  plausible?: { src?: string; domain?: string };
};

export type EventProps = Record<string, string | number | boolean | undefined>;

type ShipsiteEvent = { name: string; path: string; props: EventProps; at: string };

type GtagFn = (command: string, eventName: string, params?: EventProps) => void;

declare global {
  interface Window {
    __shipsiteEvents?: ShipsiteEvent[];
    gtag?: GtagFn;
    plausible?: (name: string, options?: { props?: EventProps }) => void;
    clarity?: (action: string, ...rest: unknown[]) => void;
  }
}

const analyticsTags: AnalyticsTags = (rawSiteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags ?? {};
const isProductionBuild = process.env.NEXT_PUBLIC_BUILD_ENV === "production";
const EVENTS_ENDPOINT = "/api/_site/events";

const HEX = "0123456789abcdef";

function randomHex(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += HEX[byte >> 4] + HEX[byte & 15];
  return out.slice(0, length);
}

// One attempt per page load: task_start opens it, task_complete closes it.
let attemptId = "";
let taskStarted = false;

function currentAttemptId(): string {
  if (!attemptId) attemptId = randomHex(16);
  return attemptId;
}

export function trackEvent(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined") return;
  const record: ShipsiteEvent = { name, path: window.location.pathname, props, at: new Date().toISOString() };
  (window.__shipsiteEvents ??= []).push(record);
  forwardToAnalytics(name, props);
  sendToWorker(record);
}

// task_start fires only for the attempt's first start; a later start in the
// same page load carries retry so the record still counts one attempt.
export function trackTask(name: "task_start" | "task_complete", props: EventProps = {}): void {
  const withAttempt: EventProps = { attempt_id: currentAttemptId(), ...props };
  if (name === "task_start") {
    if (taskStarted) withAttempt.retry = true;
    taskStarted = true;
  }
  trackEvent(name, withAttempt);
}

export function trackPageView(): void {
  if (typeof window === "undefined") return;
  const props: EventProps = {};
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const reloaded = navigation?.type === "reload";
  const referrer = document.referrer;
  let sameSite = false;
  if (referrer) {
    try {
      sameSite = new URL(referrer).hostname === window.location.hostname;
    } catch {
      sameSite = false;
    }
  }
  if (sameSite && !reloaded) {
    // A visitor walking between this site's own pages: not an entrance.
    trackEvent("page_view", props);
    return;
  }
  props.entrance = true;
  if (referrer) {
    try {
      props.referrer = new URL(referrer).hostname;
    } catch {
      // No parsable referrer host to record.
    }
  }
  const utmSource = new URLSearchParams(window.location.search).get("utm_source");
  if (utmSource) props.utm_source = utmSource.slice(0, 120);
  trackEvent("page_view", props);
}

// Production only, and only when the owner's analytics script has loaded:
// a tag configured but not connected forwards to nothing.
function forwardToAnalytics(name: string, props: EventProps): void {
  if (!isProductionBuild) return;
  if (analyticsTags.ga4 && typeof window.gtag === "function") {
    window.gtag("event", name, props);
  }
  if (analyticsTags.plausible && typeof window.plausible === "function") {
    window.plausible(name, { props });
  }
  if (analyticsTags.clarity && typeof window.clarity === "function") {
    window.clarity("event", name);
    window.clarity("set", "funnel_step", name);
  }
}

function sendToWorker(record: ShipsiteEvent): void {
  const body = JSON.stringify(record);
  try {
    if (typeof navigator.sendBeacon === "function") {
      if (navigator.sendBeacon(EVENTS_ENDPOINT, new Blob([body], { type: "application/json" }))) return;
    }
  } catch {
    // Beacon refused: fall through to fetch.
  }
  void fetch(EVENTS_ENDPOINT, { method: "POST", body, keepalive: true })
    .then((response) => response.body?.cancel())
    .catch(() => {
      // Measurement must never surface as a page error.
    });
}
