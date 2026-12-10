"use client";

// The owner's analytics tags, loaded on the production build only.
//
// Shipsite keeps lib/site-config.json's analyticsTags current from the owner's
// settings, so this file reads every id from there — a later id change needs
// no code change, and an id is never written into a component or taken from
// an environment variable at build time.
//
// Each vendor loads only when its key is present. The vendor bootstraps (the
// dataLayer/gtag and clarity stubs) are ordinary code in the effect, never
// script text: no inline script is injected, so the CSP manifest needs no new
// hash. This file names no address beyond the five vendors' own loaders.

import { useEffect } from "react";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: (...args: unknown[]) => void;
};

export function AnalyticsTags() {
  useEffect(() => {
    // A preview (every NEXT_PUBLIC_BUILD_ENV that is not the workflow's
    // explicit production compile) must never load analytics: QA's visits
    // would land in the owner's reports.
    if (isPreviewDeployment()) return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    const win = window as AnalyticsWindow;
    const head = document.head;
    const load = (src: string, attrs: Record<string, string> = {}) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attrs)) {
        script.setAttribute(name, value);
      }
      head.appendChild(script);
    };

    if (tags.ga4) {
      win.dataLayer = win.dataLayer || [];
      win.gtag = function gtag() {
        win.dataLayer!.push(arguments);
      };
      win.gtag("js", new Date());
      win.gtag("config", tags.ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.clarity) {
      win.clarity =
        win.clarity ||
        function clarity(...args: unknown[]) {
          const q = (win.clarity as unknown as { q: unknown[] }).q;
          (q || ((win.clarity as unknown as { q: unknown[] }).q = [])).push(args);
        };
      load(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.gtm) {
      win.dataLayer = win.dataLayer || [];
      win.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }

    if (tags.cloudflare) {
      load("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    if (tags.plausible?.src) {
      load(tags.plausible.src, {
        "data-domain": tags.plausible.domain ?? "",
      });
    }
  }, []);

  return null;
}
