"use client";
import Image from "@/components/reliable-image";
import { useEffect, useRef, useState } from "react";
import type { HomeMedia } from "@/types/home";

export function ProgressiveProductImage({ media, priority = false }: { media: HomeMedia; priority?: boolean }) {
  const root = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(priority);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (priority || !root.current) return;
    if (!("IntersectionObserver" in window)) { setNear(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: "300px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [priority]);
  const props = { alt: media.alt, fill: true as const, sizes: "(max-width: 719px) 46vw, (max-width: 1199px) 46vw, 30vw", quality: 75, style: { objectPosition: media.position ?? "50% 50%" }, unoptimized: !media.src?.startsWith("/") };
  return <span ref={root} className="product-image" data-loaded={loaded}>
    {media.src && (priority || near) && !failed && <Image {...props} src={media.src} priority={priority} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
    {(!media.src || failed) && <span className="product-image__fallback">Image unavailable</span>}
    {!priority && media.src && <noscript><Image {...props} src={media.src} /></noscript>}
  </span>;
}
