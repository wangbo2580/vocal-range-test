"use client";

import { useEffect } from "react";
import { track } from "@/lib/shipsite-events";

export function CheckoutEvents() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const control = event.target instanceof Element && event.target.closest("[data-shipsite-checkout]");
      if (control) track("checkout", { tier: control.getAttribute("data-product") || "" });
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
