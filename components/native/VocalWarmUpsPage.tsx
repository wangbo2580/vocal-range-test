import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich, firstSentence } from "./richtext";
import { SectionList, takeClosing, takeFaq, Faq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The guide: a read that hands its reader to the tools — it links to them, it does not carry them again. */
export function VocalWarmUpsPage({ content, config }: NativeRouteProps) {
  const firstCta = content.ctas[0];
  const { closing, body } = takeClosing(content.sections);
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
                Not sure which two notes to measure? Read{" "}
                <a href="/how-to-find-your-vocal-range/">how to find your vocal range</a>, then enter the notes in
                the <a href="/vocal-range-calculator/">vocal range calculator</a> to count the span in semitones.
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
