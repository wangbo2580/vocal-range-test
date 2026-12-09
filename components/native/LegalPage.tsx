import { RichText } from "./Prose";
// The three legal pages (privacy, terms, refund) are drawn one way: a reading
// column with the page's own actions at the head, sections in frozen order.
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { Container, Section, Closing } from "../Layout";
import { Prose } from "./Prose";
import type { NativeRouteProps } from "./registry";

export default function LegalPage({ content, config, route }: NativeRouteProps) {
  const primary = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  const secondary = content.ctas?.find((c) => !c.primary);
  return (
    <div className="vt-page">
      <SiteHeader config={config} currentPath={route?.path} />
      <main id="main">
        <Container className="vt-page-head">
          <h1>{content.h1}</h1>
          <RichText className="vt-lede" text={content.heroText} />
          <p className="vt-doc-actions">
            {primary ? (
              <a className="ss-btn ss-btn-primary" href={primary.href}>{primary.label}</a>
            ) : null}
            {secondary ? (
              <a className="vt-quiet-link" href={secondary.href}>{secondary.label}</a>
            ) : null}
          </p>
        </Container>
        {(content.sections ?? []).map((s) => (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
            {s.items?.length ? (
              <div className="ss-topic-list">
                {s.items.map((item) => (
                  <div key={item.title} className="ss-topic">
                    <h3>{item.title}</h3>
                    <p><Prose text={item.body} /></p>
                  </div>
                ))}
              </div>
            ) : null}
            {s.steps?.length ? (
              <ol className="vt-steps">
                {s.steps.map((step) => (
                  <li key={step.title}>
                    <h3>{step.title}</h3>
                    <p><Prose text={step.body} /></p>
                  </li>
                ))}
              </ol>
            ) : null}
          </Section>
        ))}
        <Closing
          id="back-to-tool"
          title="Measure your range"
          line="The test runs free in your browser — no account, nothing uploaded."
          action={<a className="ss-btn ss-btn-primary" href="/">Run the free range test</a>}
        />
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
