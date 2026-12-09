import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

/** Render the [text](href) links the approved copy uses. */
export function Linked({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return m ? (
          <a key={i} href={m[2]}>{m[1]}</a>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

export type LegalContent = {
  h1: string;
  heroText: string;
  ctas?: { label: string; href: string; primary: boolean }[];
  sections: { id: string; title: string; body: string }[];
  faq?: { question: string; answer: string }[];
};

/**
 * The legal pages' shared reading layout: each policy is its own numbered
 * part in an 80ch column, the questions fold under their own heading, and
 * the page ends back at the free test. Inner pages differ in their sections;
 * the chrome, type and spacing come from the one system the home carries.
 */
export default function LegalBody({ config, content }: { config: SiteConfig; content: unknown }) {
  const c = content as LegalContent;
  const strings = uiStringsFor(siteConfig.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="legal-head">
          <h1>{c.h1}</h1>
          {c.heroText ? <p className="lead legal-lede">{c.heroText}</p> : null}
        </Container>
        {c.sections.map((s) => (
          <Section key={s.id} id={s.id} title={s.title}>
            <p><Linked text={s.body} /></p>
          </Section>
        ))}
        {c.faq && c.faq.length ? (
          <Section id="faq" title={strings.faqTitle}>
            <div className="faq-list">
              {c.faq.map((f, i) => (
                <details key={i} className="faq-item">
                  <summary>{f.question}</summary>
                  <p><Linked text={f.answer} /></p>
                </details>
              ))}
            </div>
          </Section>
        ) : null}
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
