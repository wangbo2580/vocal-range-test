import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { parseNote } from "@/lib/range";
import { KeyboardStrip } from "./KeyboardStrip";
import { Rich } from "./richtext";
import { ContentTable, Faq, formatDate, Steps, takeClosing, takeFaq, type PageSection } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** One voice-type card: the approved row's cells with the piano strip lit to the range the copy states. */
function TypeCard({ name, range, sounds }: { name: string; range: string; sounds: string }) {
  const [lo, hi] = range.split(" to ").map((part) => part.trim());
  const low = lo ? parseNote(lo) : null;
  const high = hi ? parseNote(hi) : null;
  return (
    <li className="type-card">
      <KeyboardStrip low={low} high={high} />
      <div className="type-card-meta">
        <strong>{name}</strong>
        <span className="type-range">{range}</span>
        <p>{sounds}</p>
      </div>
    </li>
  );
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** A plain points list, shared by every items-style section on the page. */
function Items({ section }: { section: PageSection }) {
  if (!section.items) return null;
  return (
    <ul className="points">
      {section.items.map((i) => (
        <li key={i.title}>
          <div>
            <strong>{i.title}</strong>
            {i.body ? <Rich text={i.body} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Voice-type bands and comfortable zone": the reasoning beside the product's own example result. */
function BandsSection({ section }: { section: PageSection }) {
  return (
    <Section id={section.id} title={section.title} lead={section.body ? <Rich inline text={section.body} /> : undefined}>
      <div className="vt-split">
        <Items section={section} />
        <figure className="comfort-example">
          <KeyboardStrip low={parseNote("C3")} high={parseNote("C5")} comfortLow={parseNote("A3")} comfortHigh={parseNote("A4")} />
          <figcaption>
            An example result for a tenor: the measured band C3 to C5, with the comfortable zone — the notes to pick songs from — lit on the same strip the test shows.
          </figcaption>
        </figure>
      </div>
    </Section>
  );
}

/** "The common voice types": the approved table rendered as six cards, each with its band lit on the piano strip. */
function TypesSection({ section }: { section: PageSection }) {
  const table = section.table;
  const sourceUrl = table?.rows.map((r) => r.sourceUrl).find(Boolean);
  const sourceHost = hostOf(sourceUrl);
  return (
    <Section id={section.id} title={section.title} lead={section.body ? <Rich inline text={section.body} /> : undefined}>
      {table ? (
        <>
          <ul className="type-cards">
            {table.rows.map((r) => (
              <TypeCard key={r.recordKey ?? r.cells[0]} name={r.cells[0]} range={r.cells[1]} sounds={r.cells[2]} />
            ))}
          </ul>
          {table.lastCheckedAt ? (
            <p className="type-note">
              {sourceUrl && sourceHost ? (
                <>
                  Typical ranges checked against <a href={sourceUrl} rel="noopener">{sourceHost}</a>,{" "}
                </>
              ) : null}
              <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
            </p>
          ) : null}
        </>
      ) : null}
      <Items section={section} />
    </Section>
  );
}

/** "Passaggio and timbre": the flip table in its scroll frame, then the two judgements. */
function PassaggioSection({ section }: { section: PageSection }) {
  return (
    <Section id={section.id} title={section.title} lead={section.body ? <Rich inline text={section.body} /> : undefined}>
      {section.table ? <ContentTable table={section.table} /> : null}
      <Items section={section} />
    </Section>
  );
}

/** The vocal type test's page: a guide that teaches the task — the bands, the six types, the steps,
 *  passaggio, reliability, the questions — and hands the reader to the vocal range test, the tool's
 *  own page, where the whole instrument lives in one place. */
export function VocalTypeTestPage({ content, config }: NativeRouteProps) {
  const primaryCta = [...content.ctas].reverse().find((c) => c.primary) ?? content.ctas[content.ctas.length - 1];
  const { closing, body } = takeClosing(content.sections);
  const { faqSection, faq, body: bodyNoFaq } = takeFaq(body, content.faq);
  const faqTitle = faqSection?.title ?? "Frequently asked questions";

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} intro={content.heroText}>
          <div className="cta-row">
            <a className="btn btn-primary" href={primaryCta?.href ?? "/"}>
              {primaryCta?.label ?? "Take the voice type test"}
            </a>
          </div>
        </HeroTool>
        <article>
          {bodyNoFaq.map((s) => {
            if (s.id === "bands") return <BandsSection key={s.id} section={s} />;
            if (s.id === "types") return <TypesSection key={s.id} section={s} />;
            if (s.id === "steps") {
              return (
                <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <Rich inline text={s.body} /> : undefined}>
                  {s.steps ? <Steps steps={s.steps} /> : null}
                </Section>
              );
            }
            if (s.id === "passaggio") return <PassaggioSection key={s.id} section={s} />;
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <Rich inline text={s.body} /> : undefined}>
                <Items section={s} />
              </Section>
            );
          })}
          {faq.length || faqSection ? (
            <Section id="faq" title={faqTitle}>
              <Faq faq={faq} />
            </Section>
          ) : null}
          {closing ? (
            <Section id={closing.id} className="ss-closing-band">
              <div className="closing-inner">
                <h2>{closing.title}</h2>
                {closing.body ? <Rich className="lede" text={closing.body} /> : null}
                <div className="cta-row">
                  {primaryCta ? (
                    <a className="btn btn-primary" href={primaryCta.href}>
                      {primaryCta.label}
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
