"use client";

import Image from "@/components/reliable-image";
import Link from "next/link";
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";

import { Arrow } from "@/components/arrow";
import { DiscoverIcon } from "@/components/home/discover-icon";
import { HomepageMotion } from "@/components/motion/homepage-motion";
import { ProductShowcaseHero } from "@/components/home/product-showcase-hero/product-showcase-hero";
import type { HomepageContentData } from "@/types/homepage-content";

import styles from "./homepage-content.module.css";

function number(index: number) {
  return String(index + 1).padStart(2, "0");
}

export function HomepageContent({ data }: { data: HomepageContentData }) {
  const surfaceGallery = useRef<HTMLDivElement>(null);
  const [galleryEdges, setGalleryEdges] = useState({ start: true, end: false });
  const lightFrame = useRef(0);
  const pendingLight = useRef<{ target: HTMLAnchorElement; x: number; y: number } | null>(null);

  useEffect(() => () => {
    if (lightFrame.current) cancelAnimationFrame(lightFrame.current);
  }, []);

  useEffect(() => {
    const gallery = surfaceGallery.current;
    if (!gallery) return;
    const updateEdges = () => {
      const start = gallery.scrollLeft <= 2;
      const end = gallery.scrollLeft + gallery.clientWidth >= gallery.scrollWidth - 2;
      setGalleryEdges(current => current.start === start && current.end === end ? current : { start, end });
    };
    updateEdges();
    gallery.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(gallery);
    return () => {
      gallery.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [data.surfaces.length]);

  const scrollSurfaces = (direction: number) => {
    const gallery = surfaceGallery.current;
    if (!gallery) return;
    gallery.scrollBy({ left: direction * gallery.clientWidth * .85, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  const moveLight = (event: PointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    pendingLight.current = { target: event.currentTarget, x: event.clientX, y: event.clientY };
    if (lightFrame.current) return;
    lightFrame.current = requestAnimationFrame(() => {
      lightFrame.current = 0;
      const pending = pendingLight.current;
      if (!pending) return;
      const bounds = pending.target.firstElementChild?.getBoundingClientRect() ?? pending.target.getBoundingClientRect();
      const x = Math.min(100, Math.max(0, ((pending.x - bounds.left) / bounds.width) * 100));
      const y = Math.min(100, Math.max(0, ((pending.y - bounds.top) / bounds.height) * 100));
      pending.target.style.setProperty("--light-x", `${x.toFixed(1)}%`);
      pending.target.style.setProperty("--light-y", `${y.toFixed(1)}%`);
    });
  };

  const resetLight = (event: PointerEvent<HTMLAnchorElement>) => {
    if (lightFrame.current) cancelAnimationFrame(lightFrame.current);
    lightFrame.current = 0;
    pendingLight.current = null;
    event.currentTarget.style.removeProperty("--light-x");
    event.currentTarget.style.removeProperty("--light-y");
  };

  return (
    <HomepageMotion region="content">
      <DiscoverIcon data={data} />

      <ProductShowcaseHero collections={data.collections} />

      <section aria-labelledby="surfaces-title" className={styles.surfaces} data-home-header-tone="dark" id="surfaces">
        <div className={styles.surfaceIntro} data-editorial-copy>
          <h2 id="surfaces-title"><span>Find your</span><i>finish.</i></h2>
          <p>Explore how texture, depth and light shape each surface, then continue into the product library with that finish selected.</p>
        </div>

        <div className={styles.surfaceNavigation}>
          <span>{data.surfaces.length} finishes to explore</span>
          <div className={styles.surfaceButtons}>
            <button aria-label="Previous finishes" aria-controls="surface-gallery" disabled={galleryEdges.start} onClick={() => scrollSurfaces(-1)} type="button"><Arrow /></button>
            <button aria-label="Next finishes" aria-controls="surface-gallery" disabled={galleryEdges.end} onClick={() => scrollSurfaces(1)} type="button"><Arrow /></button>
          </div>
        </div>

        <div aria-label="Browse products by surface" className={styles.surfaceGallery} data-image-reveal id="surface-gallery" ref={surfaceGallery}>
          {data.surfaces.map((surface, index) => {
            const image = surface.image ?? data.surfaceArchiveImage;
            // Cover sizing is driven by HEIGHT in these tall frames, not only
            // by their narrow width. Account for that when selecting a source.
            const aspect = image.width && image.height ? image.width / image.height : 2;
            const sizes = `(max-width: 760px) max(72vw, ${Math.ceil(62 * aspect)}svh), (max-width: 1100px) max(34vw, ${Math.ceil(58 * aspect)}svh), max(24vw, min(${Math.ceil(67 * aspect)}svh, ${Math.ceil(768 * aspect)}px))`;
            return <Link
              aria-label={`Explore products with the ${surface.name} surface`}
              className={styles.surfacePanel}
              href={surface.href}
              prefetch={false}
              key={surface.id}
              onPointerLeave={resetLight}
              onPointerCancel={resetLight}
              onPointerMove={moveLight}
            >
              <span className={styles.surfaceImage}>
                {image.src ? <Image
                    alt={image.alt}
                    fill
                    loading="lazy"
                    showLoading
                    quality={75}
                    sizes={sizes}
                    src={image.src}
                    style={{ objectFit: "cover", "--surface-original-position": image.position ?? "50% 50%" } as CSSProperties}
                    unoptimized={!image.src.startsWith("/")}
                  /> : null}
                <span aria-hidden="true" className={styles.surfaceLight} />
              </span>
              <span className={styles.surfaceMeta}>
                <small>{number(index)}</small><strong>{surface.name}</strong><Arrow diagonal />
              </span>
            </Link>;
          })}
        </div>
      </section>

      <section aria-labelledby="home-enquiry-title" className={styles.enquiry} data-home-header-tone="dark">
        <p className={styles.enquiryChapter}>Begin a conversation</p>
        <div className={styles.enquiryHeading} data-editorial-copy>
          <h2 id="home-enquiry-title"><span>Let’s shape your</span><i>next space.</i></h2>
          <p>Bring material, scale and architectural intent together with ICON.</p>
        </div>
        <Link className={styles.enquiryLink} href="/contact"><span>Get in touch</span><Arrow diagonal /></Link>
      </section>
    </HomepageMotion>
  );
}
