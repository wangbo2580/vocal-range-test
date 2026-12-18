import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, firstSentence } from "./richtext";
import { SectionList, takeClosing, takeFaq, Faq, formatDate, lastUpdatedOf } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The guide: a read that hands its reader to the tools — it links to them, it does not carry them again. */
export function HowToFindYourVocalRangePage({ content, config }: NativeRouteProps) {
  const firstCta = content.ctas[0];
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";
  // The frozen composition names the guide's blocks; these anchors sit before the section that carries each block.
  const anchorsBefore: Record<string, readonly string[]> = {
    "warm-up": ["steps"],
    "check-with-the-calculator": ["without-a-piano"],
    example: ["worked-example", "voice-type-chart"],
    "what-range-tells-you": ["common-mistakes"],
  };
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
          <Rich className="lede" text={firstSentence(content.heroText)} />
          {updated ? (
            <p className="pg-updated">
              Last updated <time dateTime={updated}>{formatDate(updated)}</time>
            </p>
          ) : null}
        </div>
        <SectionList sections={bodyNoFaq} anchorsBefore={anchorsBefore} />
        {faq.length || faqSection ? (
          <Section id="faq" title={faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            {faq.length ? <Faq faq={faq} /> : null}
          </Section>
        ) : null}
        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              <h2>{closing.title}</h2>
              {closing.items?.length ? (
                <ul className="points">
                  {closing.items.map((item) => (
                    <li key={item.title}>
                      <div>
                        <strong>{item.title}</strong>
                        {item.body ? <Rich text={item.body} /> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="pg-related">
                Already have a reading and wonder whether to trust it? See{" "}
                <a href="/methodology/">how accurate vocal range tests are</a> and how to re-check one. Singing in a
                choir? Read <a href="/alto-vocal-range/">where the alto vocal range sits</a> and which part to try
                first.
              </p>
              {firstCta ? (
                <div className="cta-row">
                  <a className="btn btn-primary" href={firstCta.href}>
                    {firstCta.label}
                  </a>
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
