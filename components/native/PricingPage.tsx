import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { Rich } from "./richtext";
import { ContentTable, Faq, SectionList, formatDate, lastUpdatedOf, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

const CHECKOUT = "/api/pay/checkout";

type PricingCta = { label: string; href: string; primary?: boolean; action?: string; product?: string };
type CardMeta = { figure: string; period: string; note?: string; terms?: string };

import { CheckoutNotice } from "./CheckoutNotice";

/** Each card's big price figure and its terms line — the same numbers the checkout charges. */
const META: Record<string, CardMeta> = {
  Free: { figure: "$0", period: "no account" },
  Practice: { figure: "$6.99", period: "a month", terms: "Renews monthly · cancel anytime · 14-day money-back guarantee" },
  "Practice yearly": {
    figure: "$5.75",
    period: "a month",
    note: "billed $69 a year",
    terms: "Renews yearly · cancel anytime",
  },
  "Range Program": { figure: "$19", period: "once", terms: "One payment · no renewal" },
};

/** Pricing: the tiers side by side under a monthly/annual toggle, the comparison, then the billing questions. */
export function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const plans = body.find((s) => s.id === "plans");
  const rest = body.filter((s) => s.id !== "plans");
  const updated = lastUpdatedOf(content);
  const ctas = (content.ctas ?? []) as PricingCta[];
  const byLabel = (label: string) => ctas.find((c) => c.label === label);
  const items = plans?.items ?? [];
  const itemFor = (prefix: string) => items.find((i) => i.title.startsWith(prefix));

  const checkoutAttrs = (product: string) => ({
    "data-shipsite-checkout": "",
    "data-product": product,
    "data-shipsite-cta": "",
    "data-shipsite-moment": "page",
    "data-shipsite-offer": product,
  });

  const card = (
    item: { title: string; body?: string } | undefined,
    meta: CardMeta,
    opts: {
      featured?: boolean;
      mode?: "monthly" | "annual";
      cta?: PricingCta;
      product?: string;
      secondary?: boolean;
    },
  ) => {
    if (!item || !opts.cta) return null;
    const name = item.title.split(" — ")[0];
    const cls = ["plan", opts.featured ? "plan-featured" : "", opts.mode === "monthly" ? "plan-monthly" : "", opts.mode === "annual" ? "plan-annual" : ""]
      .join(" ")
      .trim();
    const href = opts.product ? `${CHECKOUT}?plan=${opts.product}` : opts.cta.href;
    return (
      <article className={cls}>
        {opts.featured ? <p className="plan-badge">{t.planBadge}</p> : null}
        <h3 className="plan-head">
          <span className="plan-name">{name}</span>
          <span className="plan-price">
            <span className="plan-amount">{meta.figure}</span> <span className="plan-period">{meta.period}</span>
          </span>
        </h3>
        {meta.note ? <p className="plan-note">{meta.note}</p> : null}
        {item.body ? <Rich inline text={item.body} /> : null}
        <div className="plan-cta">
          <a
            className={opts.secondary ? "btn btn-secondary" : "btn btn-primary"}
            href={href}
            {...(opts.product ? checkoutAttrs(opts.product) : {})}
          >
            {opts.cta.label}
          </a>
          {meta.terms ? <p className="plan-terms">{meta.terms}</p> : null}
        </div>
      </article>
    );
  };

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <CheckoutNotice t={t} />
          <Rich className="lede" text={content.heroText} />
          {updated ? (
            <p className="pg-updated">
              Last updated <time dateTime={updated}>{formatDate(updated)}</time>
            </p>
          ) : null}
        </div>

        {plans ? (
          <Section id="plans" title={plans.title} lead={plans.body ? <Rich inline text={plans.body} /> : undefined}>
            <div className="plan-grid">
              <div className="billing-toggle" role="radiogroup" aria-label={t.billingLegend}>
                <label className="billing-option">
                  <input type="radio" name="billing" id="billing-monthly" defaultChecked />
                  {t.billingMonthly}
                </label>
                <label className="billing-option">
                  <input type="radio" name="billing" id="billing-annual" />
                  {t.billingAnnual}
                  <span className="billing-save">{t.billingSave}</span>
                </label>
              </div>
              <div className="plans">
                {card(itemFor("Free"), META.Free, { cta: byLabel("Take the free test first"), secondary: true })}
                {card(itemFor("Practice —"), META.Practice, {
                  featured: true,
                  mode: "monthly",
                  cta: byLabel("Get my practice plan"),
                  product: "practice",
                })}
                {card(itemFor("Practice yearly"), META["Practice yearly"], {
                  featured: true,
                  mode: "annual",
                  cta: byLabel("Switch to yearly and save"),
                  product: "practice-annual",
                })}
                {card(itemFor("Range Program"), META["Range Program"], {
                  cta: byLabel("Buy the Range Program once"),
                  product: "range-program",
                  secondary: true,
                })}
              </div>
            </div>
            <p className="pg-table-note plan-manage">
              <a href="/api/pay/portal" data-shipsite-billing-portal="">
                {t.manageBilling}
              </a>
            </p>
          </Section>
        ) : null}

        <SectionList sections={rest} />

        {faq.length || faqSection ? (
          <Section
            id="faq"
            title={faqSection?.title ?? t.faqTitle}
            lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}
          >
            <Faq faq={faq} />
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
