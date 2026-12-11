import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContactForm } from "./ContactForm";
import { Rich } from "./richtext";
import { SectionList, takeFaq } from "./PageParts";
import type { NativeRouteProps } from "./registry";

/** Contact: the way to reach the owner is the first screen — the working message form beside the
 *  "what to write about" guidance (its photo included) — then what falls outside, and what to check
 *  before writing. On a phone the form is the first screen: fields and send button thumb-reachable. */
export function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const { body } = takeFaq(content.sections, content.faq);
  const primaryCta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  const about = body.find((s) => s.id === "what-to-write-about");
  const rest = body.filter((s) => s !== about);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-container pg-page-head contact-head">
          <h1>{content.h1}</h1>
          <Rich className="lede" text={content.heroText} />
          {primaryCta ? (
            <p className="pg-head-cta">
              <a className="quiet-link" href={primaryCta.href}>
                {primaryCta.label}
              </a>
            </p>
          ) : null}
        </div>
        {about ? (
          <div className="ss-container contact-row">
            <div className="contact-panel" id="message-form">
              <ContactForm t={t} />
            </div>
            <aside className="contact-guidance" aria-labelledby="what-to-write-about">
              <h2 id="what-to-write-about">{about.title}</h2>
              {about.body ? <Rich className="lede" text={about.body} /> : null}
              {about.items ? (
                <ul className="points">
                  {about.items.map((i) => (
                    <li key={i.title}>
                      <div>
                        <strong>{i.title}</strong>
                        {i.body ? <Rich text={i.body} /> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {about.image ? (
                <figure className="split-media contact-media">
                  <img src={about.image.src} alt={about.image.alt} loading="lazy" />
                  <figcaption>
                    <a className="media-credit" href={about.image.sourceUrl} rel="noopener noreferrer">
                      {about.image.credit}
                    </a>
                  </figcaption>
                </figure>
              ) : null}
            </aside>
          </div>
        ) : null}
        <SectionList sections={rest} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
