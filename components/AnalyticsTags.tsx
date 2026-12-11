"use client";
// The site's analytics, loaded from lib/site-config.json (analyticsTags) on the
// production build only (NEXT_PUBLIC_BUILD_ENV=production). Previews never load
// a tag. Shipsite keeps analyticsTags current from the owner's settings, so an
// id change needs no code change here: every id and the Plausible src are read
// from the config, never written.
import { useEffect } from "react";
import { isPreviewDeployment, siteConfig } from "../lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

let installed = false;

export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    if (installed) return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;
    installed = true;

    const w = window as AnalyticsWindow;
    const load = (src: string) => {
      const script = document.createElement("script");
      script.async = true;
      script.src = src;
      document.head.appendChild(script);
    };

    if (tags.ga4) {
      // GA4 (gtag.js): bootstrap as ordinary code, then the loader script.
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        (w.dataLayer as unknown[]).push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.clarity) {
      // Microsoft Clarity: queue bootstrap, then the tag script.
      if (!w.clarity) {
        const clarity = function () {
          const fn = clarity as NonNullable<AnalyticsWindow["clarity"]>;
          const q = fn.q || [];
          q.push(arguments);
          fn.q = q;
        };
        w.clarity = clarity;
      }
      load(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.gtm) {
      // Google Tag Manager: the dataLayer gtm.start event, then the container.
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }

    if (tags.cloudflare) {
      // Cloudflare Web Analytics: the beacon with its token attribute.
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.setAttribute("data-cf-beacon", JSON.stringify({ token: tags.cloudflare }));
      document.head.appendChild(script);
    }

    if (tags.plausible?.src) {
      // Plausible: src and domain read from the config, never written here.
      const script = document.createElement("script");
      script.defer = true;
      script.src = tags.plausible.src;
      script.setAttribute("data-domain", tags.plausible.domain ?? "");
      document.head.appendChild(script);
    }
  }, []);

  return null;
}
