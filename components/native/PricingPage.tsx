"use client";

import { RichText } from "./Prose";

import { useState, useEffect } from "react";
import { Closing, Container, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Prose } from "./Prose";
import type { NativeRouteProps } from "./registry";

type PlanItem = { title: string; body: string; refundCancel?: string };

// The paid plans' call to action: each one leads with its entry price and
// goes straight to the site's own checkout (backend/pay.mjs, Waffo hosted
// page). The free plan has nothing to buy — it links back to the test.
const CHECKOUT: Record<string, { href: string; label: string }> = {
  "practice-pass": { href: "/api/pay/checkout?plan=practice-pass", label: "Get 30-Day Practice Pass — $4.99 once" },
  "pro": { href: "/api/pay/checkout?plan=pro", label: "Get Pro — $5.99/month" },
  "pro-annual": { href: "/api/pay/checkout?plan=pro-annual", label: "Get Pro yearly — $59.99/year" },
};

export default function PricingPage({ content, config, route }: NativeRouteProps) {
  const [yearly, setYearly] = useState(false);
  const plans = (content.sections?.find((s) => s.id === "plans")?.items ?? []) as PlanItem[];
  const table = content.sections?.find((s) => s.id === "comparison")?.table;
  const faqSec = content.sections?.find((s) => s.id === "faq");
  const free = plans.find((p) => p.title.startsWith("Free"));
  const pro = plans.find((p) => p.title.startsWith("Pro —"));
  const proYear = plans.find((p) => p.title.startsWith("Pro yearly"));
  const pass = plans.find((p) => p.title.startsWith("30-Day"));

  // The trust line beside the offer: how many real range results were
  // completed here in the last 7 days, counted live from the site's own
  // event record. Hidden until the Worker answers — no number is invented.
  const [results7d, setResults7d] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/_site/stats")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { results7d?: unknown } | null) => {
        if (alive && data && typeof data.results7d === "number" && Number.isFinite(data.results7d)) {
          setResults7d(data.results7d as number);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const planCard = (title: string, body: string, offer: string, tier?: string, featured?: boolean, note?: string, hide?: boolean, refund?: string) => (
    <div key={title} className="ss-plan-card" data-featured={featured ? "" : undefined} hidden={hide || undefined}>
      <h3>{title}</h3>
      <p className="ss-plan-price">{offer}</p>
      {note ? <p className="ss-plan-note">{note}</p> : null}
      {refund ? <p className="ss-plan-refund">{refund}</p> : null}
      <p className="ss-plan-body">
        <Prose text={body} />
      </p>
      {tier && CHECKOUT[tier] ? (
        <a className="ss-btn ss-btn-primary" href={CHECKOUT[tier].href} data-shipsite-checkout data-product={tier}>
          {CHECKOUT[tier].label}
        </a>
      ) : (
        <a className="ss-btn" href="/">Test my range first</a>
      )}
    </div>
  );

  return (
    <div className="vt-page">
      <SiteHeader config={config} currentPath={route?.path} />
      <main id="main">
        <Container className="vt-page-head">
          <h1>{content.h1}</h1>
          <RichText className="vt-lede" text={content.heroText} />
        </Container>
        <Section id="plans" title="Plans" lead={content.sections?.find((s) => s.id === "plans")?.body}>
          <div className="ss-plan-toggle" role="group" aria-label="Billing period">
            <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
            <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly</button>
          </div>
          {results7d !== null && (
            <p className="ss-trust-count" data-results-7d={results7d}>
              <b>{results7d}</b>{" "}
              {results7d === 1 ? "real range result" : "real range results"}{" "}
              completed here in the last 7 days — counted live from completed tests, never estimated.
            </p>
          )}
          <div className="ss-plan-grid">
            {free ? planCard(free.title, free.body, "$0", undefined) : null}
            {pass ? planCard(pass.title, pass.body, "$4.99 once", "practice-pass", false, "No renewal", undefined, pass.refundCancel) : null}
            {pro ? planCard(pro.title, pro.body, "$5.99", "pro", !yearly, yearly ? undefined : "Most popular", yearly, pro.refundCancel) : null}
            {proYear ? planCard(proYear.title, proYear.body, "$59.99/year", "pro-annual", yearly, "$5.00/month, billed yearly — about 17% less than monthly", !yearly, proYear.refundCancel) : null}
          </div>
          <p className="ss-manage-plan">
            Already subscribed?{" "}
            <a href="/api/pay/portal" data-shipsite-billing-portal="true">Manage or cancel your plan</a>{" "}
            — billing portal; sign in first if asked. Also in your account menu once signed in.
          </p>
        </Section>
        {table ? (
          <Section id="comparison" title={content.sections?.find((s) => s.id === "comparison")?.title} lead={content.sections?.find((s) => s.id === "comparison")?.body}>
            <div className="ss-table-wrap">
              <table className="ss-table">
                <caption>{table.caption}</caption>
                <thead>
                  <tr>{table.columns.map((col) => <th key={col} scope="col">{col}</th>)}</tr>
                </thead>
                <tbody>
                  {table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.cells.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {table.lastCheckedAt ? <p className="vt-smallprint">Prices checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>.</p> : null}
          </Section>
        ) : null}
        <Section id="faq" title={faqSec?.title ?? "Billing questions"} lead={faqSec?.body}>
          <dl className="ss-faq">
            {(content.faq ?? []).map((f) => (
              <div key={f.question} className="ss-faq-item">
                <dt>{f.question}</dt>
                <dd><Prose text={f.answer} /></dd>
              </div>
            ))}
          </dl>
        </Section>
        <Closing id="start" title="Measure your range first" line="Every plan builds on the free test. Run it, then pick the plan that matches how often you retest." action={<a className="ss-btn ss-btn-primary" href="/">Run the free range test</a>} />
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
