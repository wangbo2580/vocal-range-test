// The vocal-range guide: the steps, how to read the result and the FAQ,
// built from the frozen copy in content/how-to-find-your-vocal-range.json
// with the same chrome, sections and type as the rest of the site's pages.

import { Closing, Container, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { RichText, Prose } from "./Prose";
import type { NativeRouteProps } from "./registry";

type GuideItem = { title?: string; body?: string };
type GuideSection = {
  id: string;
  title?: string;
  body?: string;
  items?: GuideItem[];
};

export default function VocalRangeGuidePage({ content, config, route }: NativeRouteProps) {
  const sections = (content.sections ?? []) as GuideSection[];
  const sec = (id: string) => sections.find((s) => s.id === id);
  const ctas = content.ctas ?? [];
  const next = sec("next-step");

  return (
    <div className="vt-page">
      <SiteHeader config={config} currentPath={route?.path} />
      <main id="main">
        <Container className="vt-page-head">
          <h1>{content.h1}</h1>
          <RichText className="vt-lede" text={content.heroText} />
          <div className="vt-guide-ctas">
            {ctas.map((cta, i) => (
              <a
                key={cta.href}
                href={cta.href}
                className={i === 0 ? "ss-btn ss-btn-primary" : "ss-btn"}
              >
                {cta.label}
              </a>
            ))}
          </div>
        </Container>

        {sections
          .filter((s) => s.id !== "next-step" && s.id !== "faq")
          .map((s) => (
            <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
              {s.items?.length ? (
                <Points
                  ordered={s.id === "how-to-test" || s.id === "without-a-piano"}
                  items={s.items.map((item) => ({ title: item.title, text: item.body }))}
                />
              ) : null}
            </Section>
          ))}

        <Section id="faq" title={sec("faq")?.title ?? "Questions singers ask"} lead={sec("faq")?.body ? <RichText text={sec("faq")?.body} /> : undefined}>
          <dl className="ss-faq">
            {(content.faq ?? []).map((f) => (
              <div key={f.question} className="ss-faq-item">
                <dt>{f.question}</dt>
                <dd><Prose text={f.answer} /></dd>
              </div>
            ))}
          </dl>
        </Section>

        <Closing
          id="next-step"
          title={next?.title ?? "Find your range"}
          line={<RichText text={next?.body} />}
          action={
            ctas[0] ? (
              <a className="ss-btn ss-btn-primary" href={ctas[0].href}>{ctas[0].label}</a>
            ) : (
              <a className="ss-btn ss-btn-primary" href="/">Run the free range test</a>
            )
          }
        />
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
