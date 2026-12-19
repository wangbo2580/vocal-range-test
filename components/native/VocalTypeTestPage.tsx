import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ENTRY_OFFER } from "@/lib/offer";
import { uiStringsFor } from "@/lib/ui-strings";
import { RangeTestTool } from "./RangeTestTool";
import { Faq, SectionList, formatDate, takeFaq } from "./PageParts";
import type { PageSection } from "./PageParts";
import { ExampleBandsFigure, TypeBandsFigure } from "./TypeBandsFigures";
import type { NativeRouteProps } from "./registry";

/** The copy's last factual change (2026-12-19): the visible last-updated marker under the tool. */
const LAST_UPDATED = "2026-12-19";

/** The vocal type test: the test itself first (the type estimate leads its result), then the answers below it. */
export function VocalTypeTestPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const faqTitle = faqSection?.title ?? "FAQ";

  // The figures sit where the prose explains them: the example's bands after
  // "Example", the six-band chart after "two names".
  const exampleIdx = body.findIndex((s) => s.id === "example");
  const twoNamesIdx = body.findIndex((s) => s.id === "two-names");
  const a = exampleIdx === -1 ? body.length : exampleIdx + 1;
  const b = twoNamesIdx === -1 ? a : Math.max(a, twoNamesIdx + 1);
  const head = body.slice(0, a);
  const middle = body.slice(a, b);
  const tail = body.slice(b);
  const rangeRows = (body.find((s) => s.id === "ranges")?.table?.rows ?? [])
    .map((r) => ({ name: r.cells[0] ?? "", low: r.cells[1] ?? "", high: r.cells[2] ?? "" }));

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <HeroTool title={content.h1} intro={content.heroText}>
            <RangeTestTool t={t} offer={ENTRY_OFFER} id="tool" emphasis="voice-type" />
          </HeroTool>
          <div className="ss-container">
            <p className="pg-updated">
              Last updated <time dateTime={LAST_UPDATED}>{formatDate(LAST_UPDATED)}</time>
            </p>
          </div>
          <SectionList sections={head} />
          {exampleIdx !== -1 ? (
            <ExampleBandsFigure
              rows={(body[exampleIdx].table?.rows ?? []).map((r) => ({ name: r.cells[0] ?? "", low: r.cells[1] ?? "", high: r.cells[2] ?? "" }))}
            />
          ) : null}
          <SectionList sections={middle} />
          {twoNamesIdx !== -1 ? <TypeBandsFigure rows={rangeRows} /> : null}
          <SectionList sections={tail} />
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
