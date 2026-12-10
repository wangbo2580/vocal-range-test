"use client";

// The site's shared chrome: the header row (brand, nav, phone menu) and the footer
// (every top-level page, grouped, plus the small print), styled by the site's own CSS.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Header, Footer } from "../Layout";
import { AccountArea } from "../AccountArea";
import type { SiteConfig } from "@/lib/site-config";

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  // aria-current comes from the router, not from each page passing a path.
  const pathname = usePathname();
  const here = pathname ?? currentPath;
  const links = config.nav.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      prefetch={false}
      aria-current={here === item.href ? "page" : undefined}
      className="vt-nav-link"
    >
      {item.label}
    </Link>
  ));
  // Contact is reachable from the footer; keep the header row short (brand + 2 links + menu).
  return (
    <Header
      brand={
        <Link href="/" className="vt-brand" aria-label="Vocal Range Test — home">
          {config.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={config.brandLogo} alt="" width={28} height={28} />
          ) : (
            <svg width={28} height={28} viewBox="0 0 28 28" aria-hidden="true">
              <rect width="28" height="28" rx="6" fill="#e2a63d" />
              <rect x="7" y="16" width="3" height="6" rx="1.5" fill="#171210" />
              <rect x="12.5" y="9" width="3" height="13" rx="1.5" fill="#171210" />
              <rect x="18" y="12" width="3" height="10" rx="1.5" fill="#171210" />
            </svg>
          )}
          <span>Vocal Range Test</span>
        </Link>
      }
      links={links}
      actions={<AccountArea />}
      menuLabel="Menu"
    />
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  return (
    <Footer
      smallprint={
        <>
          <span>{config.footerNote}</span>
        </>
      }
    >
      {(config.footerGroups ?? []).map((group) => (
        <div key={group.title}>
          <h3>{group.title}</h3>
          {group.links.map((link) => (
            <Link key={link.href} href={link.href} className="vt-footer-link">
              {link.label}
            </Link>
          ))}
        </div>
      ))}
    </Footer>
  );
}

export type ChromeProps = { config: SiteConfig; children?: ReactNode };
