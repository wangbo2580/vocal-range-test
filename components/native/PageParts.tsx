import { Section } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { Rich } from "./richtext";

// The kit's Faq re-exported: readsInColumn whitelists the kit's own Faq component,
// so a section whose direct child is <Faq items=.../> counts as a reading section.
export { Faq } from "@/components/Layout";

export type PageSection = PageContent["sections"][number];
type AnyTable = NonNullable<PageSection["table"]>;

function formatDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** A numbered how-to sequence: plain counters at text size, one step per row. */
export function Steps({ steps }: { steps: readonly { title: string; body: string }[] }) {
  return (
    <ol className="pg-steps">
      {steps.map((s) => (
        <li key={s.title}>
          <strong>{s.title}</strong>
          <Rich text={s.body} />
        </li>
      ))}
    </ol>
  );
}

/** A frozen copy table, scrolling inside its own frame on a phone; the checked date stated once beside it. */
export function ContentTable({ table }: { table: AnyTable }) {
  return (
    <figure className="pg-table">
      <div className="ss-scroll">
        <table>
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} scope="col">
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
                      {cell}
                    </th>
                  ) : (
                    <td key={ci}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt ? (
        <figcaption className="pg-table-note">
          Checked against the linked source,{" "}
          <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
        </figcaption>
      ) : null}
    </figure>
  );
}

/** A frozen copy section: prose lead, then its steps, table or items in the system's own carriers.
 *  Steps and body-only copy render as raw tags (an ol, a string paragraph) because the kit counts a
 *  section as reading only when its direct children are plain column tags — that is what turns on the
 *  long-read layout and the sticky page index on the guide, contact, calculator and legal pages. */
export function SectionList({ sections }: { sections: readonly PageSection[] }) {
  return (
    <>
      {sections.map((s) => {
        const hasParts = Boolean(s.steps || s.table || s.items);
        return (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body && hasParts ? <Rich inline text={s.body} /> : undefined}>
            {s.steps ? (
              <ol className="pg-steps">
                {s.steps.map((st) => (
                  <li key={st.title}>
                    <strong>{st.title}</strong>
                    <Rich text={st.body} />
                  </li>
                ))}
              </ol>
            ) : null}
            {s.table ? <ContentTable table={s.table} /> : null}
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
            {s.body && !hasParts ? s.body : null}
          </Section>
        );
      })}
    </>
  );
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
