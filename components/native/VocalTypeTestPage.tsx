import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./richtext";
import { SectionList } from "./PageParts";
import type { NativeRouteProps } from "./registry";

export function VocalTypeTestPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <div className="ss-container pg-page-head">
            <h1>{content.h1}</h1>
            <Rich className="lede" text={content.heroText} />
          </div>
          <SectionList sections={content.sections} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
