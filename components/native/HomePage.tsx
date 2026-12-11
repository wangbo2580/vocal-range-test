import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { CalculatorTool } from "./CalculatorTool";
import { VoiceTypeBands } from "./VoiceTypeBands";
import { Rich, firstSentence } from "./richtext";
import { Faq, SectionList, Steps, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

type HeroMedia = { src: string; alt: string; caption?: string; credit?: string; sourceUrl?: string };

/** The home: the test first, then how it works beside its picture, the voice-type chart drawn as bands on the strip language, reading the result, the FAQ, and back to the test. */
export function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);

  const how = bodyNoFaq.find((s) => s.id === "how-it-works");
  const chart = bodyNoFaq.find((s) => s.id === "voice-type-chart");
  const rest = bodyNoFaq.filter((s) => s !== how && s !== chart);
  const hero = (content as { hero?: HeroMedia }).hero;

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

        {how ? (
          <Section id={how.id} title={how.title} lead={how.body ? <Rich inline text={how.body} /> : undefined}>
            <div className="split-row">
              <div>{how.steps ? <Steps steps={how.steps} /> : null}</div>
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

        {chart ? (
          <Section id={chart.id} title={chart.title} lead={chart.body ? <Rich inline text={chart.body} /> : undefined}>
            <div className="split-row">
              <div>{chart.table ? <VoiceTypeBands rows={chart.table.rows} checkedAt={chart.table.lastCheckedAt} /> : null}</div>
              <figure className="split-media">
                <img src="/images/voice-type-choir.png" alt="A mixed choir performing, with voices from soprano to bass" loading="lazy" />
                <figcaption>From soprano to bass: the six classical voice types this chart compares.</figcaption>
              </figure>
            </div>
          </Section>
        ) : null}

        <Section id="hand-calculator" title={t.manualHeading}>
          <CalculatorTool t={t} offer={ENTRY_OFFER} />
        </Section>

        <SectionList sections={rest} />

        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            <Faq items={faq} />
          </Section>
        ) : null}

        {closing ? (
          <Section id={closing.id} className="ss-closing-band" title={undefined}>
            <div className="closing-inner">
              {closing.title ? <h2>{closing.title}</h2> : null}
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <div className="cta-row">
                <a className="btn btn-primary" href={primaryCta ? hrefFor(primaryCta.href) : "#tool"}>
                  {primaryCta ? primaryCta.label : "Test my vocal range"}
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
