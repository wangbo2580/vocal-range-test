import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { CalculatorTool } from "./CalculatorTool";
import { Rich } from "./richtext";
import { SectionList, takeFaq, Faq, formatDate, lastUpdatedOf } from "./PageParts";
import type { NativeRouteProps } from "./registry";

const TOOL_ID = "baritone-checker";
const TOOL_HREF = `#${TOOL_ID}`;

/**
 * The baritone guide, in the same family as the alto guide: its reader's
 * notes checked by the live calculator right where the copy asks for them,
 * then handed on to the microphone test.
 */
export function BaritoneVocalRangePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";
  const updated =
    lastUpdatedOf(content) ??
    ((content as { dateModified?: string }).dateModified ?? null);
  const checkIdx = body.findIndex((s) => s.id === "check-your-range");
  const before = checkIdx === -1 ? body : body.slice(0, checkIdx + 1);
  const after = checkIdx === -1 ? [] : body.slice(checkIdx + 1);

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
          <SectionList sections={before} />
          {checkIdx !== -1 ? (
            <section className="ss-section calc-tool" aria-label="Baritone range checker">
              <div className="ss-container">
                <CalculatorTool t={t} offer={ENTRY_OFFER} id={TOOL_ID} />
              </div>
            </section>
          ) : null}
          <SectionList sections={after} />
          {faq.length || faqSection ? (
            <Section id="faq" title={faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
              {faq.length ? <Faq faq={faq} /> : null}
            </Section>
          ) : null}
          <Section id="try-your-line" className="ss-closing-band">
            <div className="closing-inner">
              <h2>Check your own baritone range</h2>
              <p className="pg-related">
                Know your two notes? Enter them in the <a href={TOOL_HREF}>checker on this page</a>. Not sure yet? The{" "}
                <a href="/vocal-range-calculator/">vocal range calculator</a> counts any span in semitones, and{" "}
                <a href="/vocal-type-test/">the vocal type test</a> measures them with your microphone and names your
                voice type. Singing the upper line instead? See{" "}
                <a href="/alto-vocal-range/">where the alto vocal range sits</a>.
              </p>
            </div>
          </Section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
