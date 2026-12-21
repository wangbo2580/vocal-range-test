import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { Rich } from "./richtext";
import { KeyboardStrip } from "./KeyboardStrip";
import { Faq, SectionList, Steps, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";
import type { PageSection } from "./PageParts";

/** The product's own figures beside "How the test works": the keyboard strip a finished run draws,
 *  with a sample band lit, and above it the session such a run listens to (the section's approved photo). */
function ResultSample({ image }: { image?: PageSection["image"] }) {
  return (
    <>
      <figure className="kb-sample">
        <KeyboardStrip low={55} high={72} />
        <figcaption>
          A finished run: G3 to C5 — 17 semitones, about 1.4 octaves. Your result draws this same strip with your own band lit.
        </figcaption>
      </figure>
      {image ? (
        <figure className="vt-photo">
          <picture>
            <source
              type="image/avif"
              srcSet="/images/derived/how-it-works-singing.w480.avif 480w"
              sizes="(min-width: 1100px) 420px, 92vw"
            />
            <img
              src="/images/derived/how-it-works-singing.w480.webp"
              srcSet="/images/derived/how-it-works-singing.w480.webp 480w"
              sizes="(min-width: 1100px) 420px, 92vw"
              alt={image.alt}
              loading="lazy"
            />
          </picture>
          <figcaption>
            {image.credit ? (
              <>
                {image.alt} — photo: <a href={image.sourceUrl} rel="noopener">{image.credit}</a>
              </>
            ) : (
              image.alt
            )}
          </figcaption>
        </figure>
      ) : null}
    </>
  );
}

/** The home: the test first, then how it works, the voice-type chart, reading the result, the FAQ, and back to the test. */
export function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const howSection = bodyNoFaq.find((s) => s.id === "how-it-works");
  const rest: readonly PageSection[] = bodyNoFaq.filter((s) => s !== howSection);

  const primaryCta = [...content.ctas].reverse().find((c) => c.primary) ?? content.ctas[content.ctas.length - 1];
  const quietCtas = content.ctas.filter((c) => c !== primaryCta);
  const hrefFor = (href: string) => (href === "/" ? "#tool" : href);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} lead={content.heroText}>
          <RangeTestTool t={t} offer={ENTRY_OFFER} id="tool" />
        </HeroTool>
        {howSection ? (
          <Section
            id={howSection.id}
            title={howSection.title}
            lead={howSection.body ? <Rich inline text={howSection.body} /> : undefined}
            aside={<ResultSample image={howSection.image} />}
          >
            {howSection.steps ? <Steps steps={howSection.steps} /> : null}
          </Section>
        ) : null}
        <SectionList sections={rest} />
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
            <div className="closing-inner">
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
