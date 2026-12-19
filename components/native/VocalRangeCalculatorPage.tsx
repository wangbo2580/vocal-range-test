import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { CalculatorTool } from "./CalculatorTool";
import { Rich, firstSentence } from "./richtext";
import { Faq, SectionList, takeClosing, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

const TOOL_HREF = "#calc-tool";

/** The calculator page: type two notes, read the range — the same answer card as the mic test, no microphone needed. */
export function VocalRangeCalculatorPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  // A second Q&A block on the page (its id starts with "faq-"): its items are questions and answers.
  const moreFaq = bodyNoFaq.filter((s) => (s.items ?? []).length > 0 && s.id.startsWith("faq-"));
  const bodyMain = bodyNoFaq.filter((s) => !moreFaq.includes(s));

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} lead={firstSentence(content.heroText)}>
          <CalculatorTool t={t} offer={ENTRY_OFFER} id="calc-tool" />
        </HeroTool>
        <article>
        <div className="ss-container"><p className="pg-updated">Last updated <time dateTime="2026-12-12">12 December 2026</time></p></div>
        <SectionList sections={bodyMain} />
        {moreFaq.map((s) => (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <Rich inline text={s.body} /> : undefined}>
            <Faq faq={(s.items ?? []).map((q) => ({ question: q.title, answer: q.body }))} />
          </Section>
        ))}
        {faq.length || faqSection ? (
          <Section id="faq" title={faqSection?.title ?? t.faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
            <Faq faq={faq} />
          </Section>
        ) : null}
        {closing ? (
          <Section id={closing.id} className="ss-closing-band">
            <div className="closing-inner">
              <h2>{closing.title}</h2>
              {closing.body ? <Rich className="lede" text={closing.body} /> : null}
              <p className="pg-related">
                Re-checking a reading you already took? See{" "}
                <a href="/methodology/">how accurate vocal range tests are</a> and where readings go wrong. Weighing a
                choir part? See <a href="/alto-vocal-range/">where the alto vocal range sits</a> and which line to try
                first.
              </p>
              <div className="cta-row">
                <a className="btn btn-primary" href={TOOL_HREF}>
                  {t.calcCompute}
                </a>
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
