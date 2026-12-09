import { Container, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { SiteConfig } from "@/lib/site-config";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import RangeTestTool from "./RangeTestTool";

/** The approved first-screen drawing (.shipsite/plan/approved-drafts/home.html). */
const heroLede =
  "Find the notes you can hold. Sing a few sustained notes and get your range, voice-type estimate and a result card — free, with no sign-up.";

/** Render the [text](href) links the approved copy uses. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return m ? (
          <a key={i} href={m[2]}>{m[1]}</a>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

type Props = { config: SiteConfig; content: unknown };

export default function HomePage({ config, content }: Props) {
  const c = content as {
    h1: string;
    heroText: string;
    ctas: { label: string; href: string; primary: boolean }[];
    sections: {
      id: string;
      title: string;
      body: string;
      steps?: { title: string; body: string }[];
      items?: { title: string; body: string }[];
      table?: {
        caption: string;
        columns: string[];
        rows: { cells: string[] }[];
        lastCheckedAt?: string;
      };
    }[];
    faq: { question: string; answer: string }[];
  };
  const strings = uiStringsFor(siteConfig.language);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="home-hero-wrap">
          <div className="home-hero">
            <div>
              <h1>{c.h1}</h1>
              <p className="home-lede">{heroLede}</p>
            </div>
            <figure className="hero-media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero-singer.png"
                alt="A person singing into a microphone in a warmly lit room"
                width={640}
                height={320}
              />
            </figure>
          </div>
        </Container>

        <Container>
          <div>
            {/* The tool's own <section> carries id="range-test" (and data-state);
                a wrapper with the same id would shadow it for #range-test queries. */}
            <RangeTestTool strings={strings} />
          </div>
        </Container>

        {/* Decided mobile order: title → lede → tool card → photo (memory, 2026-12-08). */}
        <Container className="hero-media-mobile">
          <figure className="hero-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-singer.png"
              alt="A person singing into a microphone in a warmly lit room"
              width={640}
              height={320}
              loading="lazy"
            />
          </figure>
        </Container>

        {c.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.id === "how-it-works" && <p>{c.heroText}</p>}
            {section.steps && <Points ordered items={section.steps} />}
            {section.items && <Points items={section.items} />}
            {section.table && (
              <figure className="table-figure">
                <div className="table-scroll">
                <table className="data-table">
                  <caption>{section.table.caption}</caption>
                  <thead>
                    <tr>
                      {section.table.columns.map((col) => (
                        <th key={col} scope="col">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.table.rows.map((row, i) => (
                      <tr key={i}>
                        {row.cells.map((cell, j) => (
                          <td key={j}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {section.table.lastCheckedAt && (
                  <figcaption>
                    Checked <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time>
                  </figcaption>
                )}
              </figure>
            )}
            {section.id === "result-interpretation" &&
              section.items?.[2] && null /* items render above via Points */}
          </Section>
        ))}

        <Section id="faq" title="Vocal range test FAQ" lead="Questions people ask before and after testing.">
          {c.faq.map((item) => (
            <div key={item.question} className="faq-item">
              <h3>{item.question}</h3>
              <p><Linked text={item.answer} /></p>
            </div>
          ))}
        </Section>

        <Closing
          id="closing"
          title="Ready to hear where your voice sits?"
          line="Two minutes, no sign-up, and your voice never leaves your device."
          action={
            <a className="primary" href="#range-test">
              {c.ctas[0]?.label ?? "Test my voice now"}
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
