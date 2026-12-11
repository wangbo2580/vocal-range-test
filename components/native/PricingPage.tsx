import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { Rich } from "./richtext";
import { Faq, SectionList, takeClosing, takeFaq, type PageSection } from "./PageParts";
import type { NativeRouteProps } from "./registry";

const CHECKOUT = "/api/pay/checkout";
const PASS_PLAN = "pass30";
type PlanItem = NonNullable<PageSection["items"]>[number];

/** Every paid tier's button is its own checkout link; the browser leaves at once. */
function CheckoutButton({ plan, label, className }: { plan: string; label: string; className: string }) {
  return (
    <a className={className} href={`${CHECKOUT}?plan=${plan}`} data-shipsite-checkout data-product={plan}>
      {label}
    </a>
  );
}

function PlanText({ item }: { item?: PlanItem }) {
  return item?.body ? <Rich className="plan-body" text={item.body} /> : null;
}

/** The comparison, from the approved copy; checkout always charges the amount shown here. */
function ComparisonTable({ section }: { section: PageSection }) {
  const table = section.table;
  if (!table) return null;
  return (
    <figure className="pg-table">
      <div className="ss-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">What differs</span>
              </th>
              {table.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.cells[0]}>
                {r.cells.map((cell, ci) =>
                  ci === 0 ? (
                    <th key={ci} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={ci}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="pg-table-note">Checkout always charges the amount shown here.</figcaption>
    </figure>
  );
}

/** Pricing: the tiers side by side with a monthly/annual toggle, the comparison, then the questions. */
export function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const lead = content.ctas.find((c) => c.action === "checkout") ?? content.ctas[0];
  const plans = bodyNoFaq.find((s) => s.id === "plans");
  const comparison = bodyNoFaq.find((s) => s.id === "comparison");
  const rest = bodyNoFaq.filter((s) => s !== plans && s !== comparison);
  const items = plans?.items ?? [];
  const free = items.find((i) => i.title === "Free");
  const pro = items.find((i) => i.title === "Pro");
  const proYearly = items.find((i) => i.title === "Pro yearly");
  const pass = items.find((i) => i.title === "30-Day Pass");

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
        </div>

        <section id="plans" aria-label={t.plansAria} className="ss-lines">
          <input type="radio" id="billing-monthly" name="billing" className="billing-radio" defaultChecked />
          <input type="radio" id="billing-annual" name="billing" className="billing-radio" />
          <div className="ss-container">
            <div className="billing-toggle">
              <label htmlFor="billing-monthly">{t.billingMonthly}</label>
              <label htmlFor="billing-annual">
                {t.billingAnnual} <span className="billing-save">{t.billingSave}</span>
              </label>
            </div>
            <div className="plan-cards">
              <article className="plan">
                <h3 className="plan-name">{free?.title ?? "Free"}</h3>
                <p className="plan-price">
                  $0 <span className="plan-per">forever</span>
                </p>
                <PlanText item={free} />
                <div className="plan-cta">
                  <a className="btn btn-secondary" href="/">
                    Take the free test
                  </a>
                </div>
              </article>

              <article className="plan plan-featured">
                <span className="plan-badge">{t.planBadge}</span>
                <h3 className="plan-name">{pro?.title ?? "Pro"}</h3>
                <p className="plan-price price-monthly">
                  $9.99 <span className="plan-per">/month</span>
                </p>
                <div className="price-annual">
                  <p className="plan-price">
                    $8.25 <span className="plan-per">/month</span>
                  </p>
                  <p className="plan-price-note">billed $99 yearly · about two months free</p>
                </div>
                <div className="plan-desc price-monthly">
                  <PlanText item={pro} />
                </div>
                <div className="plan-desc price-annual">
                  <PlanText item={proYearly} />
                </div>
                <div className="plan-cta">
                  <CheckoutButton className="btn btn-primary buy-monthly" plan={lead?.product ?? "pro"} label={lead?.label ?? "Start Pro monthly"} />
                  <CheckoutButton className="btn btn-primary buy-annual" plan="pro-annual" label="Start Pro yearly" />
                  <Rich className="plan-refund" text={t.refundNote} />
                </div>
              </article>

              <article className="plan">
                <h3 className="plan-name">{pass?.title ?? "30-Day Pass"}</h3>
                <p className="plan-price">
                  $19.99 <span className="plan-per">once</span>
                </p>
                <PlanText item={pass} />
                <div className="plan-cta">
                  <CheckoutButton className="btn btn-secondary" plan={PASS_PLAN} label={`Start the ${pass?.title ?? "30-Day Pass"}`} />
                </div>
              </article>
            </div>
            <p className="plan-manage">
              <a href="/api/pay/portal" data-shipsite-billing-portal>
                {t.manageBilling}
              </a>
            </p>
          </div>
        </section>

        {comparison ? (
          <Section
            id={comparison.id}
            title={comparison.title}
            lead={comparison.body ? <Rich inline text={comparison.body} /> : undefined}
          >
            <ComparisonTable section={comparison} />
          </Section>
        ) : null}
        {rest.length ? <SectionList sections={rest} /> : null}
        {faq.length || faqSection ? (
          <Section
            id="faq"
            title={faqSection?.title ?? t.faqTitle}
            lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}
          >
            <Faq items={faq} />
          </Section>
        ) : null}
        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              <h2>{closing.title}</h2>
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <div className="cta-row">
                <a className="btn btn-primary" href="/">
                  Take the free test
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
