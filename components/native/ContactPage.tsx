import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Linked } from "@/components/site/LegalBody";
import ContactForm from "./ContactForm";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

export default function ContactPage({ config, content }: { config: SiteConfig; content: unknown }) {
  const c = content as {
    h1: string;
    heroText: string;
    sections: { id: string; title: string; body: string; items?: { title: string; body: string }[] }[];
    faq?: { question: string; answer: string }[];
  };
  const strings = uiStringsFor(siteConfig.language);
  const formSection = c.sections.find((s) => s.id === "write-through-the-form");
  const limits = c.sections.find((s) => s.id === "what-we-cannot-help-with");
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="legal-head">
          <h1>{c.h1}</h1>
          {c.heroText ? <p className="lead legal-lede">{c.heroText}</p> : null}
        </Container>
        <Section id="write-through-the-form" title={formSection?.title ?? "Write through the form"} lead={formSection?.body}>
          <div className="contact-grid">
            <ContactForm submitLabel={strings.contactSubmit} />
            <aside className="contact-topics">
              {(formSection?.items ?? []).map((item, i) => (
                <div key={i} className="contact-topic">
                  <h3>{item.title}</h3>
                  <p><Linked text={item.body} /></p>
                </div>
              ))}
            </aside>
          </div>
        </Section>
        {limits ? (
          <Section id={limits.id} title={limits.title} lead={limits.body} />
        ) : null}
        {c.faq && c.faq.length ? (
          <Section id="faq" title={strings.faqTitle} band>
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
