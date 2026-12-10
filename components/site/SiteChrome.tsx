// The site's shared chrome: a quiet header on the warm-black ground (brand
// left, the guide links grouped close, Contact, and Pricing as the action at
// the right with the account beside it) and a footer carrying the config's
// link groups. Server component: it reads the site's own config; the
// interactive nav row is a small client island that receives plain props (a
// client component never imports lib/site-config).

import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { ChromeNav, type ChromeLink } from "./ChromeNav";

type FooterGroup = { title: string; links: ChromeLink[] };

export function SiteHeader() {
  const t = uiStringsFor(siteConfig.language);
  const nav: ChromeLink[] = siteConfig.nav ?? [];
  const brandEntry = nav.find((l) => l.href === "/") ?? { label: siteConfig.brandName, href: "/" };
  const cta = nav.find((l) => l.href !== "/") ?? { label: "Pricing", href: "/pricing/" };
  const guides: ChromeLink[] = (siteConfig.navGroups ?? []).flatMap((g) => g.items ?? []);
  const links: ChromeLink[] = [...guides, { label: t.navContact, href: "/contact/" }];
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">{t.skipToContent}</a>
      <div className="bar ss-container">
        <ChromeNav
          brand={{ label: brandEntry.label, href: brandEntry.href, logo: siteConfig.brandLogo ?? "/brand/logo.svg" }}
          links={links}
          cta={cta}
          labels={{ openMenu: t.openMenu, closeMenu: t.closeMenu }}
        />
      </div>
    </header>
  );
}

export function SiteFooter() {
  const groups = (siteConfig.footerGroups ?? []) as FooterGroup[];
  return (
    <footer className="site-footer">
      <div className="ss-container">
        <nav className="groups" aria-label="Footer">
          {groups.map((g) => (
            <section key={g.title} className="group">
              <h2>{g.title}</h2>
              <ul>
                {g.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <p className="smallprint">{siteConfig.footerNote}</p>
      </div>
    </footer>
  );
}
