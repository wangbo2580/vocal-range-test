import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { Copy } from "./copy";
import "./pages.css";
import type { NativeRouteProps } from "./registry";

type PlanItem = { title?: string; body?: string };
type TableRow = { cells?: string[] };
type TableData = {
  caption?: string;
  columns?: string[];
  rows?: TableRow[];
  lastCheckedAt?: string;
};
type SectionData = { id?: string; title?: string; body?: string; items?: PlanItem[]; table?: TableData };

/** "Free - $0" / "Pro - $5.99 per month" -> name and price parts. */
function splitPlan(title: string): { name: string; price: string } {
  const at = title.indexOf(" - ");
  return at > 0
    ? { name: title.slice(0, at), price: title.slice(at + 3) }
    : { name: title, price: "" };
}

// Free-first launch: the owner's payment platform is not connected yet, so
// paid plans show as coming soon and nothing on the page links into checkout.
const PAID = new Set(["Pro", "Pro yearly", "30-Day Practice Pass"]);

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as SectionData[];
  const faq = (content.faq ?? []) as Array<{ question: string; answer: string }>;
  return (
    <>
      <SiteHeader config={config} />
      <main id="main" className="pricing-page">
        <Section id="intro" level={1}>
          <h1 style={{ margin: 0 }}>{content.h1}</h1>
          <p className="lead"><Copy text={content.heroText} /></p>
        </Section>
        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.items?.length ? (
              // Wrapped in a div so the Section primitive treats this as a component block, not prose:
              // the plan grid spans the container's width instead of sitting in the 80ch reading column.
              <div>
              <ul className="plans">
                {section.items.map((item) => {
                  const { name, price } = splitPlan(item.title ?? "");
                  const featured = name === "Pro";
                  const isPaid = PAID.has(name);
                  return (
                    <li key={item.title} className="plan-card" data-featured={featured ? "" : undefined}>
                      <p className="plan-name">{name}</p>
                      <p className="plan-price">{price}</p>
                      {featured ? <p className="plan-note">{t.recommendedNote}</p> : null}
                      <p className="plan-body"><Copy text={item.body ?? ""} /></p>
                      {isPaid ? (
                        <p className="plan-soon">{t.comingSoon}</p>
                      ) : (
                        <a className="plan-cta quiet" href="/">
                          {t.freeCta}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
              </div>
            ) : null}
            {section.table ? (
              <figure style={{ margin: 0, overflowX: "auto" }}>
                <table className="compare">
                  <caption>
                    {section.table.caption}
                    {section.table.lastCheckedAt ? (
                      <>
                        {" "}
                        · <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time>
                      </>
                    ) : null}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.compareHeader}</th>
                      {(section.table.columns ?? []).map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(section.table.rows ?? []).map((row) => (
                      <tr key={row.cells?.[0]}>
                        <td>{row.cells?.[0]}</td>
                        {row.cells?.slice(1).map((cell, index) => (
                          <td key={index}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </figure>
            ) : null}
            {section.id === "faq" && faq.length ? (
              <div>
              <ul className="faq-list">
                {faq.map((item) => (
                  <li key={item.question}>
                    <details>
                      <summary>{item.question}</summary>
                      <p><Copy text={item.answer} /></p>
                    </details>
                  </li>
                ))}
              </ul>
              </div>
            ) : null}
          </Section>
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
