"use client";

// The site's shared chrome: a quiet header on the warm-black ground (brand
// left, the guide links grouped close, the account beside them, Pricing as the
// action at the right) and a footer carrying the config's link groups. Client
// component: the header reads usePathname for aria-current and the config
// arrives as a plain prop from each page (a client component never imports
// lib/site-config for its values).

import { usePathname } from "next/navigation";
import { useState } from "react";
import { AccountArea } from "@/components/AccountArea";
import { SiteEvents } from "@/components/SiteEvents";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

type ChromeLink = { label: string; href: string };
type FooterGroup = { title: string; links: ChromeLink[] };

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const path = currentPath ?? pathname ?? "/";
  const [open, setOpen] = useState(false);
  const nav: ChromeLink[] = config.nav ?? [];
  const brandEntry = nav.find((l) => l.href === "/") ?? { label: config.brandName, href: "/" };
  const cta = nav.find((l) => l.href !== "/") ?? { label: "Pricing", href: "/pricing/" };
  const guides: ChromeLink[] = (config.navGroups ?? []).flatMap((g) => g.items ?? []);
  const links: ChromeLink[] = [...guides, { label: t.navContact, href: "/contact/" }];
  const current = (href: string): "page" | undefined => {
    if (href === "/") return path === "/" ? "page" : undefined;
    return path.startsWith(href) ? "page" : undefined;
  };
  const close = () => setOpen(false);
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">{t.skipToContent}</a>
      <div className="bar ss-container">
        <a className="brand" href={brandEntry.href} aria-current={current(brandEntry.href)}>
          {config.brandLogo ? (
            <img className="brand-logo" src={config.brandLogo} alt="" width={30} height={30} />
          ) : null}
          <span>{brandEntry.label}</span>
        </a>
        <nav className="site-nav" aria-label="Main">
          {links.map((l) => (
            <a key={l.href} href={l.href} aria-current={current(l.href)}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <a className="header-cta" href={cta.href} aria-current={current(cta.href)}>
            {cta.label}
          </a>
          <AccountArea />
          <button
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls="phone-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? t.closeMenu : t.openMenu}
          </button>
        </div>
      </div>
      <div id="phone-menu" className={open ? "phone-menu open" : "phone-menu"} hidden={!open}>
        {links.map((l) => (
          <a key={l.href} href={l.href} aria-current={current(l.href)} onClick={close}>
            {l.label}
          </a>
        ))}
        <a className="phone-cta" href={cta.href} aria-current={current(cta.href)} onClick={close}>
          {cta.label}
        </a>
        <AccountArea layout="list" />
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = (config.footerGroups ?? []) as FooterGroup[];
  return (
    <footer className="site-footer">
      <SiteEvents />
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
        <p className="smallprint">Vocal Range Test · Operated by an individual based in China · <a href="mailto:hello@vocalrangetest.tools">hello@vocalrangetest.tools</a></p>
        <p className="smallprint"><a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="/cookies/">Cookies &amp; storage</a> · <a href="/refund-policy/">Refund policy</a> · <a href="/refund/">Request a refund</a> · <a href="/contact/">Contact</a></p>
        <p className="smallprint">Trademarks belong to their owners. No endorsement is implied.</p>
      </div>
    </footer>
  );
}
