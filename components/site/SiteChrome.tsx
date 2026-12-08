import Link from "next/link";
import { siteConfig } from "@/lib/site-config";
import { Footer, Header } from "@/components/Layout";

/** The site's brand mark: three piano keys, the middle one brass. */
function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="6" y="10" width="12" height="44" rx="4" fill="#F3EAE0" />
      <rect x="22" y="10" width="12" height="44" rx="4" fill="#E8A23C" />
      <rect x="38" y="10" width="12" height="44" rx="4" fill="#F3EAE0" />
      <rect x="15" y="10" width="7" height="26" rx="3" fill="#171210" />
      <rect x="31" y="10" width="7" height="26" rx="3" fill="#171210" />
      <rect x="47" y="10" width="7" height="26" rx="3" fill="#171210" />
    </svg>
  );
}

export function SiteHeader({ path }: { path: string }) {
  const links = siteConfig.nav.map((item) => {
    const current = path === item.href || (item.href !== "/" && path.startsWith(item.href));
    return (
      <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined}>
        {item.label}
      </Link>
    );
  });
  return (
    <Header
      brand={
        <Link className="ss-brand" href="/">
          <BrandMark />
          <span>{siteConfig.brandName}</span>
        </Link>
      }
      links={<>{links}</>}
      menuLabel="Menu"
    />
  );
}

export function SiteFooter() {
  return (
    <Footer smallprint={siteConfig.footerNote}>
      {(siteConfig.footerGroups ?? []).map((group) => (
        <div className="ss-footer-col" key={group.title}>
          <p className="ss-footer-heading">{group.title}</p>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}

/** The page's shell pieces every route renders: the skip link target sits on the tool. */
export { BrandMark };
