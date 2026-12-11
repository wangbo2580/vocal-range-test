import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { Rich, firstSentence } from "./richtext";
import { Faq, SectionList, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

type HeroMedia = { src: string; alt: string; caption?: string; credit?: string; sourceUrl?: string };

const TOOL_HREF = "#calc-tool";

/** The calculator page: the same test tool, preset to the two-note mode — enter two notes, read the range card, no microphone needed. */
export function VocalRangeCalculatorPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);

  const worked = bodyNoFaq.find((s) => s.id === "worked-example");
  const rest = bodyNoFaq.filter((s) => s !== worked);
  const hero = (content as { hero?: HeroMedia }).hero;

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} lead={firstSentence(content.heroText)}>
          <RangeTestTool t={t} offer={ENTRY_OFFER} initialMode="manual" id="calc-tool" />
        </HeroTool>

        {worked ? (
          <Section id={worked.id} title={worked.title}>
            <div className="split-row">
              <div>{worked.body ? <Rich text={worked.body} /> : null}</div>
              {hero ? (
                <figure className="split-media">
                  <img src={hero.src} alt={hero.alt} loading="lazy" />
                  {hero.caption ? <figcaption>{hero.caption}</figcaption> : null}
                  {hero.credit ? (
                    <p className="media-credit">
                      {hero.sourceUrl ? (
                        <a href={hero.sourceUrl} rel="noopener">
                          {hero.credit}
                        </a>
                      ) : (
                        hero.credit
                      )}
                    </p>
                  ) : null}
                </figure>
              ) : null}
            </div>
          </Section>
        ) : null}

        <SectionList sections={rest} />

        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            <Faq items={faq} />
          </Section>
        ) : null}

        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              {closing.title ? <h2>{closing.title}</h2> : null}
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <div className="cta-row">
                <a className="btn btn-primary" href={TOOL_HREF}>
                  {t.calcCompute}
                </a>
              </div>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
