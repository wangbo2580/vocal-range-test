import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { Rich, firstSentence } from "./richtext";
import { Faq, SectionList, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The home: the test first, then how it works, the voice-type chart, reading the result, the FAQ, and back to the test. */
export function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);

  const primaryCta = [...content.ctas].reverse().find((c) => c.primary) ?? content.ctas[content.ctas.length - 1];
  const quietCtas = content.ctas.filter((c) => c !== primaryCta);
  const hrefFor = (href: string) => (href === "/" ? "#tool" : href);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} lead={firstSentence(content.heroText)}>
          <RangeTestTool t={t} offer={ENTRY_OFFER} />
        </HeroTool>
        <SectionList sections={bodyNoFaq} />
        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            <Faq faq={faq} />
          </Section>
        ) : null}
        {closing ? (
          <Section
            id={closing.id}
            className="ss-closing-band"
            title={undefined}
          >
            <div className="ss-container closing-inner">
              <h2>{closing.title}</h2>
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <div className="cta-row">
                <a className="btn btn-primary" href={primaryCta ? hrefFor(primaryCta.href) : "#tool"}>
                  {primaryCta ? primaryCta.label : "Find my vocal range now"}
                </a>
                <span className="quiet-actions">
                  {quietCtas.map((c) => (
                    <a key={c.label} className="quiet-link" href={hrefFor(c.href)}>
                      {c.label}
                    </a>
                  ))}
                </span>
              </div>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
