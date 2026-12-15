import { HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { parseNote } from "@/lib/range";
import { KeyboardStrip } from "./KeyboardStrip";
import { Rich } from "./richtext";
import { Faq, formatDate, type PageSection } from "./PageParts";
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

/** "How the estimate works": the three answers beside the singer the test listens to. */
function HowRow({ section }: { section: PageSection }) {
  return (
    <Section id={section.id} title={section.title} lead={section.body ? <Rich inline text={section.body} /> : undefined}>
      <div className="vt-split">
        <ul className="points">
          {section.items?.map((i) => (
            <li key={i.title}>
              <div>
                <strong>{i.title}</strong>
                {i.body ? <Rich text={i.body} /> : null}
              </div>
            </li>
          ))}
        </ul>
        <figure className="vt-photo">
          <picture>
            <source
              type="image/avif"
              srcSet="/images/derived/how-it-works-singing.w960.avif 960w, /images/derived/how-it-works-singing.w480.avif 480w"
              sizes="(min-width: 1100px) 400px, 92vw"
            />
            <img
              src="/images/derived/how-it-works-singing.w960.webp"
              srcSet="/images/derived/how-it-works-singing.w960.webp 960w, /images/derived/how-it-works-singing.w480.webp 480w"
              sizes="(min-width: 1100px) 400px, 92vw"
              alt="A woman wearing headphones sings into a handheld microphone in a living room, gesturing with her free hand."
              loading="lazy"
            />
          </picture>
          <figcaption>
            The session this test measures: a singer at home, holding her lowest and highest notes into a microphone.
          </figcaption>
        </figure>
      </div>
    </Section>
  );
}

/** "The voice types": the approved table rendered as six cards, each with its band lit on the piano strip. */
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
      {section.items ? (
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
      ) : null}
    </Section>
  );
}

/** "What to do with the answer": the items plus the product's own example result, so this stretch has something to land on. */
function ChooseSongsSection({ section }: { section: PageSection }) {
  return (
    <Section id={section.id} title={section.title} lead={section.body ? <Rich inline text={section.body} /> : undefined}>
      <figure className="comfort-example">
        <KeyboardStrip low={parseNote("C3")} high={parseNote("C5")} comfortLow={parseNote("A3")} comfortHigh={parseNote("A4")} />
        <figcaption>
          An example result for a tenor: the measured band C3 to C5, with the comfortable zone — the notes to pick songs from — lit on the same strip the test shows.
        </figcaption>
      </figure>
      {section.items ? (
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
      ) : null}
    </Section>
  );
}

/** The voice-type search's page: the test preset so the hedged type answer leads, then how it answers, the six types, what to do with the result, the questions, and back to the test. */
export function VocalTypeTestPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const primaryCta = [...content.ctas].reverse().find((c) => c.primary) ?? content.ctas[content.ctas.length - 1];
  const quietCtas = content.ctas.filter((c) => c !== primaryCta);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} lead={content.heroText}>
          <div className="cta-row">
            {primaryCta ? (
              <a className="btn btn-primary" href={primaryCta.href}>
                {primaryCta.label}
              </a>
            ) : null}
            <span className="quiet-actions">
              {quietCtas.map((c) => (
                <a key={c.label} className="quiet-link" href={c.href}>
                  {c.label}
                </a>
              ))}
            </span>
          </div>
        </HeroTool>
        <article>
        {content.sections.map((s) => {
          if (s.id === "how-it-answers") return <HowRow key={s.id} section={s} />;
          if (s.id === "types") return <TypesSection key={s.id} section={s} />;
          if (s.id === "choose-songs") return <ChooseSongsSection key={s.id} section={s} />;
          return (
            <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <Rich inline text={s.body} /> : undefined}>
              {s.items ? (
                <ul className="points">
                  {s.items.map((i) => (
                    <li key={i.title}>
                      <div>
                        <strong>{i.title}</strong>
                        {i.body ? <Rich text={i.body} /> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
          );
        })}
        {content.faq?.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq faq={content.faq} />
          </Section>
        ) : null}
        <Section id="get-started" className="ss-closing-band" title={undefined}>
          <div className="closing-inner">
            <div className="cta-row">
              {primaryCta ? (
                <a className="btn btn-primary" href={primaryCta.href}>
                  {primaryCta.label}
                </a>
              ) : null}
              <span className="quiet-actions">
                {quietCtas.map((c) => (
                  <a key={c.label} className="quiet-link" href={c.href}>
                    {c.label}
                  </a>
                ))}
              </span>
            </div>
          </div>
        </Section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
