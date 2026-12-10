"use client";

// The header's interactive row: the brand, the nav links (aria-current by
// pathname), the Pricing action and the account area on one desktop row, and
// the phone menu drawer. Config values arrive as plain props.

import { usePathname } from "next/navigation";
import { useState } from "react";
import { AccountArea } from "@/components/AccountArea";

export type ChromeLink = { label: string; href: string };

export function ChromeNav({
  brand,
  links,
  cta,
  labels,
}: {
  brand: { label: string; href: string; logo: string };
  links: ChromeLink[];
  cta: ChromeLink;
  labels: { openMenu: string; closeMenu: string };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = (href: string): "page" | undefined => {
    if (href === "/") return pathname === "/" ? "page" : undefined;
    return pathname.startsWith(href) ? "page" : undefined;
  };
  const close = () => setOpen(false);
  return (
    <>
      <a className="brand" href={brand.href} aria-current={current(brand.href)}>
        <img src={brand.logo} alt="" width={30} height={30} />
        <span>{brand.label}</span>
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
          {open ? labels.closeMenu : labels.openMenu}
        </button>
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
    </>
  );
}
