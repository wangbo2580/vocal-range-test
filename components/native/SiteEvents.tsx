"use client";

// Reports page_view once per route view, at the moment the view happens.
import { useEffect } from "react";
import { trackPageView } from "@/lib/telemetry";

export default function SiteEvents() {
  useEffect(() => {
    trackPageView();
  }, []);
  return null;
}
