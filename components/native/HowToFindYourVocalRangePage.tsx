import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./richtext";
import { SectionList, Steps, takeClosing, takeFaq, Faq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The guide: a read that hands its reader to the tools — it links to them, it does not carry them again.
 *  Approved composition: page head (h1 + full hero lede + the test CTA), the three steps, a split row
 *  putting the no-piano methods beside the dim studio photograph, reading the result, FAQ, then the
 *  closing action band back to the home tool. */
export function HowToFindYourVocalRangePage({ content, config }: NativeRouteProps) {
  const primaryCta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);

  const steps = bodyNoFaq.find((s) => s.id === "steps");
  const noPiano = bodyNoFaq.find((s) => s.id === "without-a-piano");
  const rest = bodyNoFaq.filter((s) => s !== steps && s !== noPiano);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
          {primaryCta ? (
            <p className="pg-head-cta">
              <a className="btn btn-primary" href={primaryCta.href}>
                {primaryCta.label}
              </a>
            </p>
          ) : null}
        </div>

        {steps ? (
          <Section id={steps.id} title={steps.title} lead={steps.body ? <Rich inline text={steps.body} /> : undefined}>
            {steps.steps ? <Steps steps={steps.steps} /> : null}
          </Section>
        ) : null}

        {noPiano ? (
          <Section id={noPiano.id} title={noPiano.title} lead={noPiano.body ? <Rich inline text={noPiano.body} /> : undefined}>
            <div className="split-row">
              <div>
                {noPiano.items ? (
                  <ul className="points">
                    {noPiano.items.map((i) => (
                      <li key={i.title}>
                        <div>
                          <strong>{i.title}</strong>
                          <Rich text={i.body} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <figure className="split-media">
                <img
                  src="/images/hero-singer.png"
                  alt="A singer recording a take in a dim studio, singing with no instrument beside her"
                  loading="lazy"
                />
                <figcaption>No piano here either: hold each note and let the test name it.</figcaption>
                <p className="media-credit">
                  <a href="https://www.pexels.com/photo/side-view-of-a-woman-in-a-music-studio-7086729/" rel="noopener">
                    cottonbro studio via Pexels
                  </a>
                </p>
              </figure>
            </div>
          </Section>
        ) : null}

        <SectionList sections={rest} />

        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? "Frequently asked questions"} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            {faq.length ? <Faq items={faq} /> : null}
          </Section>
        ) : null}

        <Section id="get-started" className="ss-closing-band">
          <div className="closing-inner">
            {closing?.title ? <h2>{closing.title}</h2> : null}
            {closing?.body ? <Rich className="lede" text={closing.body} /> : null}
            {primaryCta ? (
              <div className="cta-row">
                <a className="btn btn-primary" href={primaryCta.href}>
                  {primaryCta.label}
                </a>
              </div>
            ) : null}
          </div>
        </Section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
