"use client";

import Image, { type ImageLoaderProps, type ImageProps } from "next/image";
import { useState } from "react";
import homepageImages from "@/content/homepage-image-variants.json";

function homepageLoader({ src, width }: ImageLoaderProps) {
  const size = homepageImages.widths.find(value => value >= width) ?? homepageImages.widths[homepageImages.widths.length - 1] ?? 1920;
  const name = src.slice(src.lastIndexOf("/") + 1, -5);
  return `/assets/home/responsive/${name}-${size}.webp`;
}

/** Keep the same photograph if optimization fails; never substitute a product. */
export default function ReliableImage({ src, unoptimized, loader, onError, ...props }: ImageProps) {
  const [originalSource, setOriginalSource] = useState<ImageProps["src"] | null>(null);
  const direct = unoptimized || originalSource === src || (typeof src === "string" && /^https?:\/\//.test(src));
  const prepared = typeof src === "string" && homepageImages.sources.includes(src);
  return <Image {...props} src={src} unoptimized={direct} loader={loader ?? (prepared ? homepageLoader : undefined)} onError={event => {
    if (!direct) {
      setOriginalSource(src);
      return;
    }
    onError?.(event);
  }} />;
}
