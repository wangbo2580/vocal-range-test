// The pricing contract's entry offer (monetization/1.3): Practice,
// $6.99/month — the cheapest paid way in. The contract has no intro price
// and no deadline, so the button states today's real price and the terms
// line says what follows it. "Cancel anytime" is allowed by the refund
// policy: subscriptions run to the end of the paid period. Every card at a
// paywall moment takes this object, so the site can never show two prices
// for one plan. The paywall moment is the result only (no wait card: the
// test finishes locally in seconds).

export type EntryOffer = {
  /** Funnel id (data-shipsite-offer). */
  id: string;
  /** The plan's tier id (data-product): matches /api/pay/plan and checkout. */
  tierId: string;
  /** The button's words, with the price the contract charges today. */
  button: string;
  /** The price terms under the button; null when nothing follows. */
  terms: string | null;
  /** Straight to this plan's hosted checkout. */
  href: string;
  /** The one comparison line beside the entry offer (a one-time pass, not a second button). */
  secondaryLabel: string;
  secondaryHref: string;
};

export const ENTRY_OFFER: EntryOffer = {
  id: "practice",
  tierId: "practice",
  button: "Start Practice — $6.99/month",
  terms: "Renews monthly · cancel anytime · 14-day money-back guarantee",
  href: "/api/pay/checkout?plan=practice",
  secondaryLabel: "Prefer one payment? The 30-Day Range Program, $19 — compare plans",
  secondaryHref: "/pricing/",
};
