import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Faq, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { Rich } from "./richtext";
import { SectionList, takeFaq, formatDate, lastUpdatedOf } from "./PageParts";

/** /soprano-vocal-range/ — article in the same family as /alto-vocal-range/. */
export function SopranoVocalRangePage({ content, config }: NativeRouteProps) {
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const [firstCta, secondCta] = content.ctas ?? [];
  const updated =
    lastUpdatedOf(content) ??
    ((content as { dateModified?: string }).dateModified ?? null);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <div className="ss-container pg-page-head">
            <h1>{content.h1}</h1>
            <Rich className="lede" text={content.heroText} />
            {updated ? (
              <p className="pg-updated">
                Last updated <time dateTime={updated}>{formatDate(updated)}</time>
              </p>
            ) : null}
          </div>
          <SectionList sections={body} />
          {faq.length || faqSection ? (
            <Section
              id="faq"
              title={faqSection?.title ?? "Frequently asked questions"}
              lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}
            >
              <Faq items={faq} />
            </Section>
          ) : null}
          {firstCta ? (
            <Section id="try-it" className="ss-closing-band">
              <div className="closing-inner">
                <p className="pg-related">
                  Not sure whether your voice sits here?{" "}
                  <a href="/vocal-range-calculator/">Work out your range from your two notes</a>, then compare
                  it with the notes above, or read the{" "}
                  <a href="/alto-vocal-range/">alto vocal range</a> and the{" "}
                  <a href="/baritone-vocal-range/">baritone vocal range</a> to compare.
                </p>
                <div className="cta-row">
                  <a className="btn btn-primary" href={firstCta.href}>
                    {firstCta.label}
                  </a>
                  {secondCta ? (
                    <a className="btn btn-secondary" href={secondCta.href}>
                      {secondCta.label}
                    </a>
                  ) : null}
                </div>
              </div>
            </Section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
