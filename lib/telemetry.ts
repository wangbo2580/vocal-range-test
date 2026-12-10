// The site's own event record (backend/events.mjs, owner-accounts.md
// "Events"): one fire-and-forget POST per moment — page_view, task_start,
// task_complete and export. The site runs in aggregate mode
// (runtimePrivacy.analytics = "aggregate"): no sid is sent or stored, nothing
// is kept in the visitor's browser, and a failed or missing endpoint never
// touches the tool that reported the event.
type EventProps = Record<string, string | number | boolean>;

declare global {
  interface Window {
    clarity?: (...args: unknown[]) => void;
  }
}

export function track(name: string, props?: EventProps): void {
  try {
    // Mirror every recorded moment into Clarity so its recordings can be
    // opened filtered on the step (owner-accounts.md "Events", item 2).
    window.clarity?.("event", name);
    window.clarity?.("set", "funnel_step", name);
    const body = JSON.stringify({
      name,
      path: window.location.pathname,
      props: props ?? {},
    });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      // sendBeacon survives the tab closing mid-test; a JSON blob keeps the
      // Worker's readJson() path simple.
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
      return;
    }
    void fetch("/api/_site/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {
      // A dropped analytics event is not a tool failure.
    });
  } catch {
    // Analytics must never break the tool that reported it.
  }
}
