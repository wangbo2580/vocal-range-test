"use client";

import { useEffect, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

/**
 * When a checkout could not open, the Worker sends the visitor back to the
 * pricing page with ?checkout=<reason>. Say what happened in plain words, here
 * where the plans are; never leave a bare parameter unexplained.
 */
export function CheckoutNotice({ t }: { t: UiStrings }) {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("checkout");
    if (value === "unavailable" || value === "sign_in_required" || value === "unknown_plan") setReason(value);
  }, []);
  if (!reason) return null;
  const text =
    reason === "unavailable"
      ? t.checkoutUnavailable
      : reason === "sign_in_required"
        ? t.checkoutSignIn
        : t.checkoutUnknownPlan;
  return (
    <p className="pp-checkout-notice" role="status">
      {text}
    </p>
  );
}
