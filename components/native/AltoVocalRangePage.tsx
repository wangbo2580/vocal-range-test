import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./richtext";
import { SectionList, takeFaq, Faq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/**
 * The alto guide, in the same family as the how-to-find guide: a read that hands
 * its reader to the tools — the closing band links to them and carries their ctas.
 */
export function AltoVocalRangePage({ content, config }: NativeRouteProps) {
  const firstCta = content.ctas[0];
  const secondCta = content.ctas[1];
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
        </div>
        <SectionList sections={body} />
        {faq.length || faqSection ? (
          <Section id="faq" title={faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            {faq.length ? <Faq faq={faq} /> : null}
          </Section>
        ) : null}
        <Section id="try-your-line" className="ss-closing-band">
          <div className="closing-inner">
            <p className="pg-related">
              Ready to hold a pencil against your own line? The{" "}
              <a href="/vocal-range-calculator/">vocal range calculator</a> counts any span in semitones, and{" "}
              <a href="/how-to-find-your-vocal-range/">how to find your vocal range</a> walks the measuring itself
              step by step.
            </p>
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
      </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
