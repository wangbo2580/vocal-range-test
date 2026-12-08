"use client";

// Loads the owner's analytics tags (lib/site-config.json, key analyticsTags)
// on the production build only, never on a preview. Renders nothing: the
// vendors' bootstrap code below runs as ordinary code inside this effect,
// never as inline script text. Each tag loads only when its key is present,
// and every id comes from the config, so Shipsite can rotate ids without a
// code change.
import { useEffect } from "react";
import rawSiteConfig from "@/lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  gtm?: string;
  plausible?: { src?: string; domain?: string };
};

const analyticsTags: AnalyticsTags =
  (rawSiteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags ?? {};

type VendorWindow = {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

function appendScript(src: string, attrs: Record<string, string> = {}): void {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) {
    script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

export default function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const w = window as Window & VendorWindow;

    // Google Analytics 4 (gtag.js)
    if (analyticsTags.ga4) {
      const tagged = window as Window & { dataLayer?: unknown[] };
      tagged.dataLayer = tagged.dataLayer || [];
      function gtag(..._args: unknown[]): void {
        // gtag.js processes arguments objects pushed into dataLayer.
        tagged.dataLayer?.push(arguments);
      }
      window.gtag = gtag as unknown as Window["gtag"];
      gtag("js", new Date());
      gtag("config", analyticsTags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${analyticsTags.ga4}`);
    }

    // Microsoft Clarity
    if (analyticsTags.clarity) {
      type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };
      const clarity: ClarityFn = Object.assign(
        function (...args: unknown[]) {
          (clarity.q ??= []).push(args);
        },
        { q: [] as unknown[] }
      );
      window.clarity = clarity as unknown as Window["clarity"];
      appendScript(`https://www.clarity.ms/tag/${analyticsTags.clarity}`);
    }

    // Google Tag Manager
    if (analyticsTags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${analyticsTags.gtm}`);
    }

    // Cloudflare Web Analytics
    if (analyticsTags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: analyticsTags.cloudflare }),
      });
    }

    // Plausible
    if (analyticsTags.plausible?.src) {
      const attrs: Record<string, string> = {};
      if (analyticsTags.plausible.domain) {
        attrs["data-domain"] = analyticsTags.plausible.domain;
      }
      appendScript(analyticsTags.plausible.src, attrs);
    }
  }, []);

  return null;
}
