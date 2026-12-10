// The home page: the tool first, then the questions a singer asks in the order they ask them.
// The first screen follows the approved comp: title and lede on the left of the stage grid,
// the working tool card on the right, the example line under the card, the photo below.

import Link from "next/link";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";
import { Section, Closing } from "../Layout";
import RangeTestTool from "./RangeTestTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type Step = { title?: string; body?: string };
type Row = { cells: string[]; status?: string };

/** Frozen copy prose carries [label](/path/) links; render them as links, never as literal markdown. */
function Prose({ text }: { text?: string }) {
  if (!text) return null;
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return m ? <Link key={i} href={m[2]}>{m[1]}</Link> : <span key={i}>{part}</span>;
      })}
    </>
  );
}

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const c = content;
  const section = (id: string) => c.sections.find((s) => s.id === id);
  const chart = section("voice-type-chart");
  const table = chart && Array.isArray((chart as { table?: unknown }).table)
    ? ((chart as { table: { caption?: string; columns: string[]; rows: Row[] } }).table)
    : undefined;

  return (
    <div className="vt-page">
      <SiteHeader config={config} currentPath={route?.path} />
      <main id="main">
        {/* First screen: title + lede | tool. Nothing else above the fold. */}
        <div className="vt-stage ss-container">
          <div className="vt-intro">
            <h1>{c.h1}</h1>
            <p className="vt-lede">
              <Prose text={c.heroText} />
            </p>
          </div>
          <div className="vt-panel">
            <RangeTestTool strings={t} />
            <p className="vt-example">{t.exampleLine}</p>
          </div>
        </div>

        {c.sections.map((s) => {
          const sec = s as {
            id: string; title: string; body?: string;
            steps?: Step[]; items?: Step[];
            table?: { caption?: string; columns: string[]; rows: Row[] };
          };
          if (sec.id === "voice-type-chart") {
            return (
              <Section key={sec.id} id={sec.id} title={sec.title} lead={<Prose text={sec.body} />}>
                {table ? (
                  <>
                    <div className="vt-tablewrap">
                      <table className="vt-table">
                        {table.caption ? <caption>{table.caption}</caption> : null}
                        <thead>
                          <tr>
                            {table.columns.map((col) => (
                              <th key={col} scope="col">{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, i) => (
                            <tr key={i}>
                              {row.cells.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="vt-checked">
                      Typical ranges last checked <time dateTime="2026-12-08">8 December 2026</time>. Not sure how to measure yours? Follow{" "}
                      <Link href="/how-to-find-your-vocal-range/">how to find your vocal range</Link>, step by step.
                    </p>
                  </>
                ) : null}
              </Section>
            );
          }
          if (sec.id === "faq") {
            return (
              <Section key={sec.id} id={sec.id} title={sec.title} lead={<Prose text={sec.body} />}>
                <dl className="vt-faq">
                  {c.faq?.map((q) => (
                    <div key={q.question} className="vt-faq-item">
                      <dt>{q.question}</dt>
                      <dd><Prose text={q.answer} /></dd>
                    </div>
                  ))}
                </dl>
              </Section>
            );
          }
          if (sec.id === "start-test") {
            return (
              <Closing
                key={sec.id}
                id={sec.id}
                title={sec.title}
                line={<Prose text={sec.body} />}
                action={<a className="vt-btn-primary" href="#range-test">{t.startMic}</a>}
              />
            );
          }
          const list = sec.steps ?? sec.items;
          // how-it-works renders as numbered cards; result-interpretation as meaning cards.
          const cardClass = sec.id === "how-it-works" ? "vt-cards" : "vt-meaning";
          const ListTag = (sec.id === "how-it-works" ? "ol" : "ul") as "ol" | "ul";
          return (
            <Section key={sec.id} id={sec.id} title={sec.title} lead={<Prose text={sec.body} />}>
              {list?.length ? (
                <ListTag className={cardClass}>
                  {list.map((step, i) => (
                    <li key={step.title ?? i}>
                      <strong>{step.title}</strong>
                      <span><Prose text={step.body} /></span>
                    </li>
                  ))}
                </ListTag>
              ) : null}
            </Section>
          );
        })}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
