import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { PageContent, SiteConfig } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import { Rich } from "./richtext";
import { Faq, SectionList, takeFaq } from "./PageParts";

type Props = { content: PageContent; config: SiteConfig };

/** A legal page: the policy as approved — head, sections in order, its FAQ — in the site's system. */
export function LegalDoc({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <Rich className="lede" text={content.heroText} /> : null}
          {content.ctas.length ? (
            <p className="quiet-actions">
              {content.ctas.map((c) => (
                <a key={c.label} className="quiet-link" href={c.href}>
                  {c.label}
                </a>
              ))}
            </p>
          ) : null}
        </div>
        <article>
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
