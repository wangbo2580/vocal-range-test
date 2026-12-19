"use client";

import { useEffect, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

/**
 * When a checkout could not open, the Worker sends the visitor back to the
 * pricing page with ?checkout=<reason>&reason=<detail>. Say what happened in
 * plain words, here where the plans are; never leave a bare parameter
 * unexplained, and never a generic retry when the Worker gave a specific reason.
 */
export function CheckoutNotice({ t }: { t: UiStrings }) {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("checkout");
    const detail = params.get("reason");
    const key =
      value === "unavailable" && detail === "network"
        ? "unavailable:network"
        : value === "unavailable" && (detail === "no_store" || detail === "catalog" || detail === "product")
          ? "unavailable:setup"
          : value;
    // "create" is the Worker's code for a checkout the provider refused to
    // create: the store is not approved for live payments yet.
    const refused =
      value === "store_not_approved" || value === "create" || (value === "unavailable" && detail === "create");
    if (refused || key === "unavailable" || key === "unavailable:network" || key === "unavailable:setup" || key === "sign_in_required" || key === "unknown_plan")
      setReason(key);
  }, []);
  if (!reason) return null;
  const text =
    reason === "store_not_approved" || reason === "create"
      ? t.checkoutStoreNotApproved
      : reason === "unavailable"
      ? t.checkoutUnavailable
      : reason === "unavailable:setup"
        ? t.checkoutNotSetUp
        : reason === "unavailable:network"
          ? t.checkoutNetwork
          : reason === "sign_in_required"
            ? t.checkoutSignIn
            : t.checkoutUnknownPlan;
  return (
    <p className="pp-checkout-notice" role="status">
      {text}
    </p>
  );
}
