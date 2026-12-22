import { Points, Section } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { Rich } from "./richtext";

export type PageSection = PageContent["sections"][number];
type AnyTable = NonNullable<PageSection["table"]>;

export function formatDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** A numbered how-to sequence: plain counters at text size, one step per row.
 *  Each step scans as a bold title line, one short instruction, then any
 *  detail broken into sub-points — never one long paragraph per item. */
export function Steps({ steps }: { steps: readonly { title: string; body: string; points?: readonly string[] }[] }) {
  return (
    <ol className="pg-steps">
      {steps.map((s) => (
        <li key={s.title}>
          <strong>{s.title}</strong>
          {s.body ? <Rich text={s.body} /> : null}
          {s.points && s.points.length > 0 ? (
            <ul className="step-points">
              {s.points.map((point) => (
                <li key={point}>
                  <Rich text={point} />
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** The page's questions and answers: one openable row each, told apart by space, not rules. */
export function Faq({ faq }: { faq: readonly { question: string; answer: string }[] }) {
  return (
    <div className="pg-faq">
      {faq.map((q) => (
        <details key={q.question}>
          <summary>{q.question}</summary>
          <Rich text={q.answer} />
        </details>
      ))}
    </div>
  );
}

/** A frozen copy table, scrolling inside its own frame on a phone; the checked date stated once beside it. */
export function ContentTable({ table }: { table: AnyTable }) {
  const sourceUrl = table.rows.map((r) => r.sourceUrl).find(Boolean);
  const sourceHost = (() => {
    if (!sourceUrl) return null;
    try {
      return new URL(sourceUrl).hostname;
    } catch {
      return null;
    }
  })();
  return (
    <figure className="pg-table">
      <div className="ss-scroll">
        <table>
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} scope="col" style={c === "Typical range" || c === "Comfortable zone" || c === "Comfortable range" ? { whiteSpace: "nowrap" } : undefined}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, ri) => (
              <tr key={ri}>
                {r.cells.map((cell, ci) =>
                  ci === 0 ? (
                    <th key={ci} scope="row">
                      <Rich inline text={cell} />
                    </th>
                  ) : (
                    // A cell may carry a markdown link (a row's source citation);
                    // inline Rich keeps plain cells byte-identical to before.
                    <td key={ci}>
                      <Rich inline text={cell} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt && !table.columns.includes("Checked") ? (
        <figcaption className="pg-table-note">
          {sourceUrl && sourceHost ? (
            <>
              Checked against <a href={sourceUrl} rel="noopener">{sourceHost}</a>,{" "}
              <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
            </>
          ) : (
            <>
              Checked <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
            </>
          )}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** A frozen copy section: prose lead, then its steps, table or items in the system's own carriers. */
export function SectionList({
  sections,
  anchorsBefore,
}: {
  sections: readonly PageSection[];
  /** Extra anchor ids placed just before the section with that id. */
  anchorsBefore?: Readonly<Record<string, readonly string[]>>;
}) {
  return (
    <>
      {sections.map((s) => (
        <Section
          key={s.id}
          id={s.id}
          title={s.title} lead={s.body ? <Rich inline text={s.body} /> : undefined}
          aside={
            /* A small table alone in the column beside a long list leaves the
               column half empty: it leads in the flow instead. */
            s.asideTable && !s.table && !(s.items && s.items.length >= 2) ? (
              <ContentTable table={s.asideTable} />
            ) : s.asideTable && s.table && s.items?.length ? (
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
            ) : undefined
          }>{anchorsBefore?.[s.id]?.map((anchor) => <span key={anchor} id={anchor} className="ss-anchor" />)}
          {s.steps ? <Steps steps={s.steps} /> : null}
          {s.asideTable && (s.table || (s.items && s.items.length >= 2)) ? <ContentTable table={s.asideTable} /> : null}
          {s.table ? <ContentTable table={s.table} /> : null}
          {/* A section with both tables keeps them in the flow and gives the column to its list. */}
          {s.asideTable && s.table && s.items?.length ? null : s.items ? (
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
      ))}
    </>
  );
}

/** The page's latest checked/observed date, for the visible last-updated marker. */
export function lastUpdatedOf(content: PageContent): string | null {
  const candidates: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === "string") {
      const match = value.match(/\d{4}-\d{2}-\d{2}/);
      if (match) candidates.push(match[0]);
    }
  };
  add(content.heroText);
  for (const section of content.sections ?? []) {
    add(section.body);
    add(section.table?.lastCheckedAt);
    for (const row of section.table?.rows ?? []) add(row.observedAt);
  }
  candidates.sort();
  return candidates.length ? candidates[candidates.length - 1] : null;
}

/** The section whose id marks the page's end renders as the Closing, not as a plain section. */
export function takeClosing(sections: readonly PageSection[]): { closing?: PageSection; body: PageSection[] } {
  const closing = sections.find((s) => s.id === "get-started" || s.id === "closing" || s.id === "next-steps");
  return { closing, body: closing ? sections.filter((s) => s !== closing) : [...sections] };
}

/** The page's FAQ section: its approved title when the sections carry one, the shared label when not. */
export function takeFaq(
  sections: readonly PageSection[],
  faq?: readonly { question: string; answer: string }[],
): { faqSection?: PageSection; faq: { question: string; answer: string }[]; body: PageSection[] } {
  const faqSection = sections.find((s) => s.id === "faq");
  return {
    faqSection,
    faq: [...(faq ?? [])],
    body: faqSection ? sections.filter((s) => s !== faqSection) : [...sections],
  };
}
