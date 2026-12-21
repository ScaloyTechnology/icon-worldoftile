"use client";
import { useEffect, useId, useState, type CSSProperties } from "react";
import { BRAND_LOGO } from "@/lib/brand";
import fallbackLogo from "../../public/brand/icon-logo-vertical.png";
import styles from "./site-loader.module.css";

export type LoaderPhase = "loading" | "leaving" | "hidden";
export const LOADER_EXIT_MS = 700;

/** Cached outline artwork and a static alpha mask keep the liquid fill lightweight. */
export function BrandLoader({ phase = "loading", progress = 0, label = "Loading ICON website", trackLifecycle = true, logoSrc = BRAND_LOGO.src }: {
  phase?: LoaderPhase;
  progress?: number;
  label?: string;
  trackLifecycle?: boolean;
  logoSrc?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [failedArtwork, setFailedArtwork] = useState("");
  const [loadedArtwork, setLoadedArtwork] = useState("");
  // The shared SVG trims the raster at its final ink pixel. Referencing that
  // SVG inside another filtered/masked image clips the tagline during scaling.
  // Use a smaller uncropped PNG here and position the artwork in the same
  // 200-unit box; the original transparent margins stay inside the source.
  const originalLogo = (logoSrc.split(/[?#]/)[0] ?? logoSrc).endsWith(BRAND_LOGO.src);
  const sourceScale = 200 / BRAND_LOGO.width;
  const preferredArtwork = originalLogo ? {
    href: "/brand/icon-loader-optimized.png",
    x: -1001 * sourceScale,
    y: -967 * sourceScale,
    width: 4500 * sourceScale,
    height: 4500 * sourceScale,
  } : { href: logoSrc, x: 0, y: 0, width: 200, height: 205.44 };
  const artworkImage = failedArtwork === preferredArtwork.href
    ? { href: fallbackLogo.src, x: 0, y: 0, width: 200, height: 205.44 }
    : preferredArtwork;
  const artworkReady = loadedArtwork === artworkImage.href;

  useEffect(() => {
    let disposed = false;
    const image = new window.Image();
    image.onload = async () => {
      // Decode before revealing, rather than doing that work during the fill.
      await image.decode().catch(() => {});
      if (!disposed) setLoadedArtwork(artworkImage.href);
    };
    image.onerror = () => { if (!disposed) setFailedArtwork(preferredArtwork.href); };
    image.src = artworkImage.href;
    return () => { disposed = true; image.onload = null; image.onerror = null; };
  }, [artworkImage.href, preferredArtwork.href]);

  return <>
    <div className={`site-loader-shell ${styles.loader}`} data-site-loader={trackLifecycle ? "" : undefined} data-state={phase} aria-hidden={phase === "hidden"}>
      <div className={styles.backdrop} data-loader-backdrop />
      <div className={styles.mark} data-loader-logo data-artwork-ready={artworkReady} role="status" aria-label={label}>
        {!artworkReady && <span className={styles.fallbackMark} aria-hidden="true">ICON<small>WORLD OF TILE</small></span>}
        <svg viewBox="-8 -8 216 221.44" aria-hidden="true" focusable="false" style={{ visibility: artworkReady ? "visible" : "hidden" }}>
          <defs>
            <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="-8" y="-8" width="216" height="221.44" style={{ maskType: "alpha" }}>
              <image {...artworkImage} />
            </mask>
          </defs>
          {originalLogo && failedArtwork !== preferredArtwork.href && <image className={styles.outline} href="/brand/icon-loader-outline.png" x="-8" y="-8" width="216" height="221.44" />}
          {/* Measure the visible logo, excluding the uncropped source margins. */}
          <rect data-loader-artwork x="0" y="0" width="200" height="205.44" fill="none" />
          <g mask={`url(#${id}-mask)`}>
            {(!originalLogo || failedArtwork === preferredArtwork.href) && <rect x="-8" y="-8" width="216" height="221.44" fill="currentColor" opacity=".15" />}
            <rect className={styles.finishedArtwork} x="-8" y="-8" width="216" height="221.44" fill="currentColor" />
            <g className={styles.liquid} style={{ transform: `translateY(${(1 - progress) * 235 - 25}px)` } as CSSProperties}>
              <path className={styles.wave} d="M-200 6 Q-175 0 -150 6 T-100 6 T-50 6 T0 6 T50 6 T100 6 T150 6 T200 6 T250 6 T300 6 T350 6 T400 6 V430 H-200Z" fill="currentColor" />
            </g>
          </g>
        </svg>
      </div>
    </div>
    <noscript><style>{".site-loader-shell{display:none!important}"}</style></noscript>
  </>;
}
