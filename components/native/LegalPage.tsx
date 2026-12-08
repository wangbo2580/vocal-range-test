import { Container, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Copy } from "./copy";
import type { NativeRouteProps } from "./registry";

type SectionData = { id?: string; title?: string; body?: string };

export default function LegalPage({ route, config, content }: NativeRouteProps) {
  const sections = (content.sections ?? []) as SectionData[];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container>
          <Section id="top" level={1}>
            <h1 style={{ margin: 0 }}>{content.h1}</h1>
            {content.heroText ? <p className="lead"><Copy text={content.heroText} /></p> : null}
          </Section>
          {sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <p><Copy text={section.body} /></p> : null}
            </Section>
          ))}
        </Container>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
