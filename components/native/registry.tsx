import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { ContactPage } from "./ContactPage";
import { CookiesPage } from "./CookiesPage";
import { HowToFindYourVocalRangePage } from "./HowToFindYourVocalRangePage";
import { VocalWarmUpsPage } from "./VocalWarmUpsPage";
import { MethodologyPage } from "./MethodologyPage";
import { PricingPage } from "./PricingPage";
import { PrivacyPage } from "./PrivacyPage";
import { RefundPolicyPage } from "./RefundPolicyPage";
import { RefundPage } from "./RefundPage";
import { TermsPage } from "./TermsPage";
import { VocalTypeTestPage } from "./VocalTypeTestPage";
import { VocalRangeCalculatorPage } from "./VocalRangeCalculatorPage";
import { AltoVocalRangePage } from "./AltoVocalRangePage";
import { BaritoneVocalRangePage } from "./BaritoneVocalRangePage";
import { SopranoVocalRangePage } from "./SopranoVocalRangePage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/how-to-find-your-vocal-range/": HowToFindYourVocalRangePage,
  "/vocal-warm-ups/": VocalWarmUpsPage,
  "/methodology/": MethodologyPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund-policy/": RefundPolicyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/vocal-type-test/": VocalTypeTestPage,
  "/vocal-range-calculator/": VocalRangeCalculatorPage,
  "/alto-vocal-range/": AltoVocalRangePage,
  "/baritone-vocal-range/": BaritoneVocalRangePage,
  "/soprano-vocal-range/": SopranoVocalRangePage,
};

