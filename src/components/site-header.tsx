"use client";

import Link from "next/link";
import Image from "next/image";
import { useRef, useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import type { NavigationItem } from "@/types/navigation";
import type { SiteLogo } from "@/types/contact-settings";
import { Arrow } from "./arrow";
import { MeetIconNavigation } from "./meet-icon-navigation";
import { ProductsNavigation } from "./products-navigation";
import { HOME_CINEMATIC_EVENT, cinematicHidesHeader, type HomeCinematicPhase } from "@/lib/animation/home-cinematic";

// Use the serialized server snapshot on the first client render too. Keeping
// a separate client import can mix old HTML with a new menu during refreshes.
export function SiteHeader({ logo, navigation }: Readonly<{ logo: SiteLogo; navigation: readonly NavigationItem[] }>) {
  // Applications is reached through Products, never through the header.
  // Apply this at render time too, including older serialized layout menus.
  const headerNavigation = navigation.filter(item =>
    item.label.trim().toLowerCase() !== "applications"
    && !/^\/applications(?:[/?#]|$)/.test(item.href),
  );
  const header = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const previousOverflow = useRef<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const [cinematicVisibility, setCinematicVisibility] = useState({ pathname, hidden: false });
  // The initial header is visible in SSR and hydration for the loader handoff.
  const sequenceHidden = pathname === "/" && cinematicVisibility.pathname === pathname && cinematicVisibility.hidden;
  const isCurrent = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  useEffect(() => { dialog.current?.close(); }, [pathname]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const value = window.scrollY > 24 ? "true" : "false";
      const currentHeader = header.current;
      if (!currentHeader) return;
      const hero = pathname === "/" ? document.querySelector<HTMLElement>("[data-cinematic-hero]") : null;
      const hidden = pathname === "/" && cinematicHidesHeader(hero?.dataset.cinematicPhase);
      setCinematicVisibility(previous => previous.pathname === pathname && previous.hidden === hidden ? previous : { pathname, hidden });
      if (hidden && dialog.current?.open) dialog.current.close();
      if (currentHeader.dataset.scrolled !== value) currentHeader.dataset.scrolled = value;

      const footer = document.querySelector<HTMLElement>(".site-footer");
      const footerBounds = footer?.getBoundingClientRect();
      const overlapsFooter = Boolean(
        footerBounds
        && footerBounds.top <= currentHeader.getBoundingClientRect().height
        && footerBounds.bottom > 0,
      );
      const footerTheme = overlapsFooter ? "dark" : "light";
      if (currentHeader.dataset.footerTheme !== footerTheme) currentHeader.dataset.footerTheme = footerTheme;
      const homeHero = document.querySelector<HTMLElement>("[data-home-hero]");
      const heroBounds = homeHero?.getBoundingClientRect();
      const heroTheme = heroBounds && heroBounds.top <= currentHeader.offsetHeight && heroBounds.bottom > currentHeader.offsetHeight / 2
        ? "dark" : "light";
      if (currentHeader.dataset.heroTheme !== heroTheme) currentHeader.dataset.heroTheme = heroTheme;
      // Preserve the existing tone controller for homepage and product sections.
      if (pathname === "/" || pathname === "/products") {
        const sampleY = Math.max(24, currentHeader.offsetHeight / 2);
        const section = Array.from(document.querySelectorAll<HTMLElement>("[data-home-header-tone], [data-header-theme]"))
          .find(element => {
            const bounds = element.getBoundingClientRect();
            return bounds.top <= sampleY && bounds.bottom > sampleY;
          });
        currentHeader.dataset.theme = section?.dataset.homeHeaderTone ?? section?.dataset.headerTheme ?? "light";
        if (section?.dataset.homeHeaderTreatment === "transparent") currentHeader.dataset.transparent = "true";
        else delete currentHeader.dataset.transparent;
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const cinematicChange = (event: Event) => {
      if (pathname !== "/") return;
      const next = (event as CustomEvent<{ phase: HomeCinematicPhase }>).detail?.phase;
      setCinematicVisibility({ pathname, hidden: cinematicHidesHeader(next) });
      schedule();
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener(HOME_CINEMATIC_EVENT, cinematicChange);
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener(HOME_CINEMATIC_EVENT, cinematicChange);
      resize.disconnect();
      if (header.current) delete header.current.dataset.footerTheme;
      if (header.current) delete header.current.dataset.heroTheme;
      if (header.current && (pathname === "/" || pathname === "/products")) {
        delete header.current.dataset.theme;
        delete header.current.dataset.transparent;
      }
    };
  }, [pathname]);

  useEffect(() => () => {
    if (previousOverflow.current !== null) document.body.style.overflow = previousOverflow.current;
  }, []);

  function close() {
    dialog.current?.close();
    if (previousOverflow.current !== null) {
      document.body.style.overflow = previousOverflow.current;
      previousOverflow.current = null;
    }
    trigger.current?.focus({ preventScroll: true });
  }

  return <header className="site-header" data-sequence-hidden={sequenceHidden ? "true" : undefined} aria-hidden={sequenceHidden || undefined} inert={sequenceHidden} data-hero-theme={pathname === "/" || pathname === "/products" ? "dark" : undefined} ref={header}>
    <Link className="wordmark" href="/" aria-label="ICON — World of Tile home">
      <Image src={logo.src} alt={logo.alt} width={logo.width} height={logo.height} priority unoptimized={!logo.src.startsWith("/")} />
    </Link>
    <nav className="desktop-nav" aria-label="Main navigation">
      {headerNavigation.map(item => item.href === "/meet-icon"
        ? <MeetIconNavigation key={item.href} />
        : item.href === "/products" ? <ProductsNavigation key={item.href} />
        : <Link key={item.href} href={item.href} aria-current={isCurrent(item.href) ? "page" : undefined}>{item.label}</Link>)}
    </nav>
    <Link href="/contact#contact-enquiry" className="header-contact">Get in touch <span className="header-contact-icon"><Arrow diagonal /></span></Link>
    <button
      ref={trigger}
      type="button"
      className="menu-trigger"
      aria-label="Open navigation"
      aria-haspopup="dialog"
      aria-controls="site-navigation-dialog"
      aria-expanded={menuOpen}
      onClick={() => {
        if (!dialog.current || dialog.current.open) return;
        previousOverflow.current = document.body.style.overflow;
        dialog.current.showModal();
        document.body.style.overflow = "hidden";
        setMenuOpen(true);
      }}
    ><span /><span /></button>
    <dialog
      id="site-navigation-dialog"
      ref={dialog}
      className="mobile-menu"
      aria-labelledby="menu-title"
      onClose={() => {
        setMenuOpen(false);
        if (previousOverflow.current !== null) {
          document.body.style.overflow = previousOverflow.current;
          previousOverflow.current = null;
        }
      }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
    >
      <div className="menu-top">
        <span id="menu-title" className="eyebrow">Explore ICON</span>
        <button type="button" onClick={close} aria-label="Close navigation" className="menu-close">Close <span aria-hidden="true">×</span></button>
      </div>
      <nav aria-label="Mobile navigation">
        {[{ label: "Home", href: "/" }, ...headerNavigation, { label: "Contact", href: "/contact" }].map((item, index) =>
          item.href === "/meet-icon" ? <MeetIconNavigation key={item.href} mobile index={index} onNavigate={close} /> :
          item.href === "/products" ? <ProductsNavigation key={item.href} mobile index={index} onNavigate={close} /> :
          <Link href={item.href} key={item.href} aria-current={isCurrent(item.href) ? "page" : undefined} onClick={close}>
            <span className="menu-index">{String(index + 1).padStart(2, "0")}</span>{item.label}<Arrow diagonal />
          </Link>
        )}
      </nav>
      <p className="eyebrow">ICON — WORLD OF TILE</p>
    </dialog>
  </header>;
}
