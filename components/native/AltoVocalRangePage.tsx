import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./richtext";
import { SectionList, takeFaq, Faq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/**
 * The alto guide, in the same family as the how-to-find guide: a read that hands
 * its reader to the tools — the closing band links to them and carries their ctas.
 */
/** The guide's own facts drawn as one strip: alto part F3–F5, comfortable C4–E5, verses G3–C4. */
const AW_SPAN = 21; // semitones from C3 to A5
const aw = (st: number) => `${((st / AW_SPAN) * 100).toFixed(2)}%`;

function AltoWindowFigure() {
  return (
    <figure className="alto-window ss-container">
      <div
        className="aw-track"
        role="img"
        aria-label="Strip diagram: the written alto part runs F3 to F5; an alto's comfortable window sits between C4 and E5; alto verses usually hover between G3 and C4."
      >
        <span className="aw-band aw-part" style={{ left: aw(5), width: aw(12) }} aria-hidden="true" />
        <span className="aw-band aw-verse" style={{ left: aw(7), width: aw(5) }} aria-hidden="true" />
        <span className="aw-band aw-zone" style={{ left: aw(12), width: aw(4) }} aria-hidden="true" />
        <span className="aw-tick aw-tick-start" style={{ left: aw(0) }}>C3</span>
        <span className="aw-tick" style={{ left: aw(12) }}>C4 · middle C</span>
        <span className="aw-tick" style={{ left: aw(17) }}>F5</span>
        <span className="aw-tick" style={{ left: aw(21) }}>A5</span>
      </div>
      <figcaption>
        The written alto part (F3–F5), the comfortable window an alto sings in (C4–E5) and the verse
        region songs naturally dip into (G3–C4) — middle C marked.
      </figcaption>
    </figure>
  );
}

export function AltoVocalRangePage({ content, config }: NativeRouteProps) {
  const firstCta = content.ctas[0];
  const secondCta = content.ctas[1];
  const { faqSection, faq, body } = takeFaq(content.sections, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";
  const songsIdx = body.findIndex((s) => s.id === "alto-songs");
  const faqIdx = body.findIndex(
    (s) => s.id === content.sections[content.sections.findIndex((x) => x.id === "faq") + 1]?.id,
  );

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
        <div className="ss-container pg-page-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
        </div>
        {songsIdx === -1 ? <SectionList sections={body} /> : (<>
          <SectionList sections={body.slice(0, songsIdx + 1)} />
          <AltoWindowFigure />
        </>)}
        {faq.length || faqSection ? null : <SectionList sections={body.slice(songsIdx + 1)} />}
        {faq.length || faqSection ? (
          faqIdx === -1 ? <SectionList sections={body.slice(songsIdx + 1)} /> : (<>
            <SectionList sections={body.slice(songsIdx + 1, faqIdx)} />
            <Section id="faq" title={faqTitle} lead={faqSection?.body ? <Rich inline text={faqSection.body} /> : undefined}>
              {faq.length ? <Faq faq={faq} /> : null}
            </Section>
            <SectionList sections={body.slice(faqIdx)} />
          </>)
        ) : null}
        <Section id="try-your-line" className="ss-closing-band">
          <div className="closing-inner">
            <p className="pg-related">
              Ready to hold a pencil against your own line? The{" "}
              <a href="/vocal-range-calculator/">vocal range calculator</a> counts any span in semitones, and{" "}
              <a href="/how-to-find-your-vocal-range/">how to find your vocal range</a> walks the measuring itself
              step by step. Lower voices can compare on the{" "}
              <a href="/baritone-vocal-range/">baritone vocal range</a> page. If the reading came out{" "}
              <a href="/how-to-find-your-vocal-range/#common-mistakes">smaller than it feels</a>, a cold morning voice, a{" "}
              breathy low or a half-sung top note are the usual reasons; the test is worth repeating on a{" "}
              good day before you settle on a label.
            </p>
            {firstCta || secondCta ? (
              <div className="cta-row">
                {firstCta ? (
                  <a className="btn btn-primary" href={firstCta.href}>
                    {firstCta.label}
                  </a>
                ) : null}
                {secondCta ? (
                  <a className="btn btn-secondary" href={secondCta.href}>
                    {secondCta.label}
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </Section>
      </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
