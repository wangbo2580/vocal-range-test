"use client";
import { useState, useEffect } from "react";

type Allowances = Record<string, number>;
type Plan = { tier: string; limits: Allowances; tiers: Record<string, {limits: Allowances}> };
import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { Rich } from "./richtext";
import { Faq, SectionList, formatDate, lastUpdatedOf, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

const CHECKOUT = "/api/pay/checkout";

/** Pricing: the tiers side by side with a monthly/annual toggle, the comparison, then the questions. */
export function PricingPage({ content, config }: NativeRouteProps) {
  const [plan, setPlan] = useState<Plan>();
  const [annual, setAnnual] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pay/plan", { cache: "no-store", signal: controller.signal })
      .then(r => { if (!r.ok) throw Error(); return r.json(); })
      .then(setPlan).catch(() => {});
    return () => controller.abort();
  }, []);
  const quota = (tier: string, key: string) =>
    (plan?.tier === tier ? plan.limits : plan?.tiers?.[tier]?.limits)?.[key] ?? "…";
  const builder = annual ? "pro-annual" : "pro";
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const freeCta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  const updated = lastUpdatedOf(content);

  const comparison = bodyNoFaq.map(section => {
    if (section.id !== "comparison" || !section.table) return section;
    const rows = section.table.rows.map((row, index) => {
      const tier = ["free", "pro", "pro-annual", "pass-30"][index];
      if (!tier || tier === "free") return row;
      const cells = [...row.cells];
      cells[2] = `${quota(tier, "practice_sessions_per_month")} a month`;
      cells[3] = String(quota(tier, "saved_baselines"));
      if (tier !== "pass-30") cells[4] = `${quota(tier, "new_exercise_sets_per_month")} a month`;
      return { ...row, cells };
    });
    return { ...section, table: { ...section.table, rows } };
  });
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
          {updated ? (
            <p className="pg-updated">
              Last updated <time dateTime={updated}>{formatDate(updated)}</time>
            </p>
          ) : null}
        </div>
        <section id="plans" className="ss-lines" aria-label={t.plansAria}>
          <input type="radio" id="billing-monthly" onChange={() => setAnnual(false)} name="billing" className="billing-radio" defaultChecked />
          <input type="radio" id="billing-annual" onChange={() => setAnnual(true)} name="billing" className="billing-radio" />
          <div className="ss-container">
            <div className="billing-toggle">
              <label htmlFor="billing-monthly">{t.billingMonthly}</label>
              <label htmlFor="billing-annual">
                {t.billingAnnual} <span className="billing-save">{t.billingSave}</span>
              </label>
            </div>
            <div className="plan-cards">
              <article className="plan">
                <h3 className="plan-name">Free</h3>
                <p className="plan-price">
                  $0 <span className="plan-per">forever</span>
                </p>
                <ul>
                  <li>{quota("free", "tests_per_month")} tests a month</li>
                  <li>{quota("free", "saved_local_baselines")} saved baseline</li>
                  <li>The full test: lowest and highest note, semitones, octaves, voice type</li>
                </ul>
                <div className="plan-cta">
                  <a className="btn btn-secondary" href={freeCta ? freeCta.href : "/"}>
                    {freeCta ? freeCta.label : "Take the free test"}
                  </a>
                </div>
              </article>
              <article className="plan plan-featured">
                <span className="plan-badge">{t.planBadge}</span>
                <h3 className="plan-name">Range Builder</h3>
                <p className="plan-price price-monthly">
                  $9 <span className="plan-per">/month</span>
                </p>
                <div className="price-annual">
                  <p className="plan-price">
                    $7.42 <span className="plan-per">/month</span>
                  </p>
                  <p className="plan-price-note">billed $89 yearly · save 18%</p>
                </div>
                <ul>
                  <li>{quota(builder, "practice_sessions_per_month")} practice sessions a month</li>
                  <li>{quota(builder, "saved_baselines")} saved baselines</li>
                  <li>{quota(builder, "new_exercise_sets_per_month")} new exercise sets a month</li>
                </ul>
                <div className="plan-cta">
                  <a
                    className="btn btn-primary buy-monthly"
                    href={`${CHECKOUT}?plan=pro`}
                    data-shipsite-checkout
                    data-product="pro"
                  >
                    Buy Range Builder
                  </a>
                  <a
                    className="btn btn-primary buy-annual"
                    href={`${CHECKOUT}?plan=pro-annual`}
                    data-shipsite-checkout
                    data-product="pro-annual"
                  >
                    Buy Range Builder
                  </a>
                  <Rich className="plan-refund" text={t.refundNote} />
                </div>
              </article>
              <article className="plan">
                <h3 className="plan-name">30-Day Range Program</h3>
                <p className="plan-price">
                  $19.99 <span className="plan-per">one time</span>
                </p>
                <p className="plan-price-note">30 days of access — no subscription</p>
                <ul>
                  <li>{quota("pass-30", "practice_sessions_per_month")} practice sessions</li>
                  <li>{quota("pass-30", "saved_local_baselines")} saved baselines</li>
                  <li>Everything in Range Builder</li>
                </ul>
                <div className="plan-cta">
                  <a
                    className="btn btn-secondary"
                    href={`${CHECKOUT}?plan=pass-30`}
                    data-shipsite-checkout
                    data-product="pass-30"
                  >
                    Start the 30-Day Range Program
                  </a>
                </div>
              </article>
            </div>
            <p className="plan-manage">
              <a href="/api/pay/portal" data-shipsite-billing-portal>{t.manageBilling}</a>
            </p>
          </div>
        </section>
        {bodyNoFaq.length ? <SectionList sections={comparison} /> : null}
        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            <Faq faq={faq} />
          </Section>
        ) : null}
        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              <h2>{closing.title}</h2>
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <div className="cta-row">
                <a className="btn btn-primary" href={freeCta ? freeCta.href : "/"}>
                  {freeCta ? freeCta.label : "Take the free test"}
                </a>
              </div>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
