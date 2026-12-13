import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, firstSentence } from "./richtext";
import { SectionList, takeFaq, Faq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The accuracy guide, in the same family as the how-to-find guide: a read that hands its reader to the tools. */
export function MethodologyPage({ content, config }: NativeRouteProps) {
  const firstCta = content.ctas[0];
  const secondCta = content.ctas[1];
  // The closing band here is the "measure" section (the copy's final call to action).
  const closing = content.sections.find((s) => s.id === "measure");
  const body = closing ? content.sections.filter((s) => s.id !== closing.id) : content.sections;
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={firstSentence(content.heroText)} />
        </div>
        <SectionList sections={bodyNoFaq} />
        {faq.length || faqSection ? (
          <Section id="faq" title={faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            {faq.length ? <Faq faq={faq} /> : null}
          </Section>
        ) : null}
        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              <h2>{closing.title}</h2>
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              {firstCta || secondCta ? (
                <div className="cta-row">
                  {firstCta ? (
                    <a className="btn btn-primary" href={firstCta.href}>
                      {firstCta.label}
                    </a>
                  ) : null}
                  {secondCta ? (
                    <a className="btn btn-secondary" href={secondCta.href}>
                      {secondCta.label}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Section>
        ) : null}
      </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
