import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Linked } from "@/components/site/LegalBody";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

type PlanItem = { title: string; body: string };

// Which approved plan card buys which tier. This site launches free first: no checkout control may show. The paid plans
// stay listed as "Coming soon" with nothing to buy today; checkout links arrive
// when payments go live.
const CHECKOUT: Record<string, { comingSoon: string } | null> = {
  "Free": null, // the free test needs no checkout; its action is the test itself
  "Pro": { comingSoon: "Pro — coming soon" },
  "Pro, billed yearly": { comingSoon: "Pro yearly — coming soon" },
  "30-Day Practice Pass": { comingSoon: "Practice Pass — coming soon" },
};

function PlanCard({ item }: { item: PlanItem }) {
  const buy = CHECKOUT[item.title] ?? null;
  return (
    <article className="plan-card">
      <h3 className="plan-name">{item.title}</h3>
      <p className="plan-body"><Linked text={item.body} /></p>
      {buy ? (
        <span className="btn btn-primary plan-cta plan-cta-soon" aria-disabled="true">
          {buy.comingSoon}
        </span>
      ) : (
        <a className="btn btn-quiet plan-cta" href="/#range-test">Start the free test</a>
      )}
    </article>
  );
}

export default function PricingPage({ config, content }: { config: SiteConfig; content: unknown }) {
  const c = content as {
    h1: string;
    heroText: string;
    ctas: { label: string; href: string; primary: boolean }[];
    sections: {
      id: string;
      title: string;
      body: string;
      items?: PlanItem[];
      table?: { caption: string; columns: string[]; rows: { cells: string[] }[]; lastCheckedAt?: string };
    }[];
    faq: { question: string; answer: string }[];
  };
  const strings = uiStringsFor(siteConfig.language);
  const plans = c.sections.find((s) => s.id === "plans");
  const comparison = c.sections.find((s) => s.id === "comparison");
  const cta = c.sections.find((s) => s.id === "plans-cta");
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="legal-head">
          <h1>{c.h1}</h1>
          <p className="lead legal-lede">{c.heroText}</p>
          {c.ctas?.length ? (
            <div className="pricing-hero-cta">
              {c.ctas.map((ctaItem, i) => (
                <a key={i} className={ctaItem.primary ? "btn btn-primary" : "btn btn-quiet"} href={ctaItem.href}>{ctaItem.label}</a>
              ))}
            </div>
          ) : null}
        </Container>
        {plans ? (
          <Section id="plans" title={plans.title} lead={plans.body} band>
            <div className="plan-grid">
              {(plans.items ?? []).map((item, i) => (
                <PlanCard key={i} item={item} />
              ))}
            </div>
          </Section>
        ) : null}
        {comparison?.table ? (
          <Section id="comparison" title={comparison.title} lead={comparison.body}>
            <div className="table-scroll">
              <table className="data-table">
                <caption>{comparison.table.caption}</caption>
                <thead>
                  <tr>{comparison.table.columns.map((col, i) => <th key={i} scope="col">{col}</th>)}</tr>
                </thead>
                <tbody>
                  {comparison.table.rows.map((row, i) => (
                    <tr key={i}>{row.cells.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {comparison.table.lastCheckedAt ? (
              <p className="table-note">Prices checked against the live checkout on <time dateTime={comparison.table.lastCheckedAt}>{comparison.table.lastCheckedAt}</time>.</p>
            ) : null}
          </Section>
        ) : null}
        {cta ? (
          <Section id="plans-cta" title={cta.title} lead={cta.body} />
        ) : null}
        <Section id="faq" title={strings.faqTitle} lead={c.sections.find((s) => s.id === "faq")?.body}>
          <div className="faq-list">
            {c.faq.map((f, i) => (
              <details key={i} className="faq-item">
                <summary>{f.question}</summary>
                <p><Linked text={f.answer} /></p>
              </details>
            ))}
          </div>
        </Section>
        <Closing
          id="back-to-test"
          title={strings.closingTitle}
          line={strings.closingLine}
          action={<a className="btn btn-primary" href="/#range-test">{strings.closingAction}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
