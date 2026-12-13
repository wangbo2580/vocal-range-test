import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContactForm } from "./ContactForm";
import { Rich, firstSentence } from "./richtext";
import { Faq, SectionList, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

export function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={firstSentence(content.heroText)} />
          {content.ctas.length ? (
            <p className="quiet-actions">
              {content.ctas.map((c) => (
                <a key={c.label} className="quiet-link" href={c.href === "/contact/" ? "#message-form" : c.href}>
                  {c.label}
                </a>
              ))}
            </p>
          ) : null}
        </div>
        <Section id="message-form">
          <ContactForm t={t} />
        </Section>
        <SectionList sections={body} />
        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            {faq.length ? <Faq faq={faq} /> : null}
          </Section>
        ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
