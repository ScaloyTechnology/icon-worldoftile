"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { markPageAssetsReady, SITE_LOADER_COMPLETE_EVENT } from "@/lib/animation/site-loader";
import { BRAND_LOGO } from "@/lib/brand";
import { BrandLoader, LOADER_EXIT_MS, type LoaderPhase } from "./brand-loader";

const OUTLINE_HOLD_MS = 250;
const PRESENTATION_MS = 2200;

/** One arrival per layout mount. Route changes never replay a full-screen loader. */
export function SiteLoader() {
  const pathname = usePathname();
  const firstPath = useRef(pathname);
  const completed = useRef(false);
  const [phase, setPhase] = useState<LoaderPhase>("loading");
  const [progress, setProgress] = useState(0);
  const [logoSrc, setLogoSrc] = useState(BRAND_LOGO.src);

  useLayoutEffect(() => {
    let disposed = false;
    let leaving = false;
    let settled = false;
    let frame = 0;
    let deadline = 0;
    let endTimer = 0;
    let fillTimer = 0;
    let presentationTimer = 0;
    let safetyTimer = 0;
    const startedAt = performance.now();
    const animations: Animation[] = [];
    let destination: HTMLImageElement | null = null;
    let watchedLogo: HTMLImageElement | null = null;
    const overlay = document.querySelector<HTMLElement>("[data-site-loader]");
    const mark = overlay?.querySelector<HTMLElement>("[data-loader-logo]");
    const backdrop = overlay?.querySelector<HTMLElement>("[data-loader-backdrop]");
    const site = document.querySelector(".public-site") ?? document.body;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const complete = () => {
      if (disposed || settled) return;
      settled = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      watchedLogo?.removeEventListener("load", schedule);
      watchedLogo?.removeEventListener("error", schedule);
      clearTimeout(deadline);
      clearTimeout(safetyTimer);
      clearTimeout(endTimer);
      clearTimeout(fillTimer);
      clearTimeout(presentationTimer);
      window.removeEventListener("resize", interruptTransition);
      window.removeEventListener("scroll", interruptTransition);
      reduced.removeEventListener("change", interruptTransition);
      completed.current = true;
      markPageAssetsReady(pathname);
      setPhase("hidden");
      window.dispatchEvent(new CustomEvent(SITE_LOADER_COMPLETE_EVENT, { detail: { pathname } }));
    };
    const finish = () => {
      if (disposed || leaving) return;
      const firstArrival = !completed.current && firstPath.current === pathname;
      const remaining = PRESENTATION_MS - (performance.now() - startedAt);
      if (firstArrival && !reduced.matches && remaining > 0) {
        if (!presentationTimer) presentationTimer = window.setTimeout(() => {
          presentationTimer = 0;
          finish();
        }, remaining);
        return;
      }
      leaving = true;
      observer.disconnect();
      clearTimeout(deadline);
      watchedLogo?.removeEventListener("load", schedule);
      watchedLogo?.removeEventListener("error", schedule);
      markPageAssetsReady(pathname);
      if (completed.current || firstPath.current !== pathname || reduced.matches || !mark || !backdrop || typeof mark.animate !== "function") { complete(); return; }
      setProgress(1);
      setPhase("leaving");
      destination = document.querySelector<HTMLImageElement>(".site-header .wordmark img");
      if (destination) {
        const from = mark.getBoundingClientRect();
        const artwork = mark.querySelector<SVGGraphicsElement>("[data-loader-artwork]")?.getBoundingClientRect() ?? from;
        const to = destination.getBoundingClientRect();
        const headerHidden = destination.closest(".site-header")?.getAttribute("data-sequence-hidden") === "true";
        if (mark.dataset.artworkReady === "true" && !headerHidden && to.width && to.height && artwork.width && artwork.height && destination.complete && destination.naturalWidth) {
          const filter = getComputedStyle(destination).filter;
          const scaleX = to.width / artwork.width;
          const scaleY = to.height / artwork.height;
          // Align the artwork itself, excluding its protective SVG padding.
          const x = to.left - from.left - (artwork.left - from.left) * scaleX;
          const y = to.top - from.top - (artwork.top - from.top) * scaleY;
          // Filling finishes before the reveal. CSS temporarily hides the
          // header logo without mutating React-owned hydration attributes.
          animations.push(mark.animate([
            { transform: "translate(0,0) scale(1,1)", filter: "none" },
            { transform: `translate(${x}px,${y}px) scale(${scaleX},${scaleY})`, filter },
          ], { duration: LOADER_EXIT_MS, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" }));
        } else animations.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LOADER_EXIT_MS, fill: "forwards" }));
      } else animations.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LOADER_EXIT_MS, fill: "forwards" }));
      animations.push(backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LOADER_EXIT_MS, easing: "ease-out", fill: "forwards" }));
      // A resize/scroll during handoff ends it at the real header position.
      endTimer = window.setTimeout(complete, LOADER_EXIT_MS);
    };
    const inspect = () => {
      frame = 0;
      if (disposed || leaving || settled) return;
      const headerLogo = document.querySelector<HTMLImageElement>(".site-header .wordmark img");
      if (headerLogo) setLogoSrc(headerLogo.currentSrc || headerLogo.src);
      if (headerLogo !== watchedLogo) {
        watchedLogo?.removeEventListener("load", schedule);
        watchedLogo?.removeEventListener("error", schedule);
        watchedLogo = headerLogo;
        watchedLogo?.addEventListener("load", schedule);
        watchedLogo?.addEventListener("error", schedule);
      }
      const main = document.getElementById("main");
      const logoReady = completed.current || reduced.matches || !headerLogo || headerLogo.complete;
      if (logoReady && main && !site.querySelector("[data-route-pending]")) finish();
    };
    const schedule = () => { if (!frame && !leaving && !settled) frame = requestAnimationFrame(inspect); };
    const interruptTransition = () => {
      if (leaving) complete();
      else if (reduced.matches) schedule();
    };
    const observer = new MutationObserver(schedule);
    // Independent of animation readiness: a failed handoff cannot trap the page.
    safetyTimer = window.setTimeout(complete, 5500);
    observer.observe(site, { childList: true, subtree: true });
    window.addEventListener("resize", interruptTransition, { passive: true });
    window.addEventListener("scroll", interruptTransition, { passive: true });
    reduced.addEventListener("change", interruptTransition);
    if (completed.current || firstPath.current !== pathname) { setPhase("hidden"); completed.current = true; }
    else {
      setProgress(0);
      // A deliberate first-arrival presentation, not a download percentage.
      // Keep the outline visible, fill slowly, then hold the completed mark.
      fillTimer = window.setTimeout(() => setProgress(1), OUTLINE_HOLD_MS);
    }
    // A stalled stream must not trap visitors behind branding. This is a
    // maximum readiness wait, independent of the brief logo presentation.
    deadline = window.setTimeout(finish, 4000);
    schedule();
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
      clearTimeout(endTimer);
      clearTimeout(fillTimer);
      clearTimeout(presentationTimer);
      clearTimeout(safetyTimer);
      watchedLogo?.removeEventListener("load", schedule);
      watchedLogo?.removeEventListener("error", schedule);
      animations.forEach(animation => animation.cancel());
      window.removeEventListener("resize", interruptTransition);
      window.removeEventListener("scroll", interruptTransition);
      reduced.removeEventListener("change", interruptTransition);
    };
  }, [pathname]);
  return <BrandLoader phase={phase} progress={progress} logoSrc={logoSrc} />;
}
