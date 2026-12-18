import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { Faq, SectionList, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** The vocal type test: the test itself first (the type estimate leads its result), then the answers below it. */
export function VocalTypeTestPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const faqTitle = faqSection?.title ?? "FAQ";

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <HeroTool title={content.h1} intro={content.heroText}>
            <RangeTestTool t={t} offer={ENTRY_OFFER} id="tool" emphasis="voice-type" />
          </HeroTool>
          <SectionList sections={body} />
          {faq.length || faqSection ? (
            <Section id="faq" title={faqTitle}>
              {faq.length ? <Faq faq={faq} /> : null}
            </Section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
