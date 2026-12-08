import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import ContactForm from "@/components/site/ContactForm";
import { Copy } from "./copy";
import { uiStringsFor } from "@/lib/ui-strings";
import "./pages.css";
import type { NativeRouteProps } from "./registry";

type SectionData = { id?: string; title?: string; body?: string };

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as SectionData[];
  const formAfter = sections.findIndex((section) => section.id === "not-covered");
  const before = sections.slice(0, formAfter < 0 ? sections.length : formAfter);
  const after = formAfter < 0 ? [] : sections.slice(formAfter);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="top" level={1}>
          <h1 style={{ margin: 0 }}>{content.h1}</h1>
        </Section>
        <Section id="write-to-us" title={before[0]?.title} lead={before[0]?.body}>
          <ContactForm t={t} />
        </Section>
        {before.slice(1).map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            <Copy text={section.body ?? ""} />
          </Section>
        ))}
        {after.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            <Copy text={section.body ?? ""} />
          </Section>
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
