"use client";

import Image, { type ImageLoaderProps, type ImageProps } from "next/image";
import { useState } from "react";
import homepageImages from "@/content/homepage-image-variants.json";
import { ImageLoadingIndicator } from "@/components/image-loading-indicator";

function homepageLoader({ src, width }: ImageLoaderProps) {
  const size = homepageImages.widths.find(value => value >= width) ?? homepageImages.widths[homepageImages.widths.length - 1] ?? 1920;
  const name = src.slice(src.lastIndexOf("/") + 1, -5);
  return `/assets/home/responsive/${name}-${size}.webp`;
}

type ReliableImageProps = ImageProps & {
  /** Opt in inside a positioned image frame. */
  showLoading?: boolean;
  loadingTone?: "light" | "dark";
};

/** Keep the same photograph if optimization fails; never substitute a product. */
export default function ReliableImage({ src, unoptimized, loader, onLoad, onError, showLoading = false, loadingTone = "light", ...props }: ReliableImageProps) {
  const [originalSource, setOriginalSource] = useState<ImageProps["src"] | null>(null);
  const [settledImage, setSettledImage] = useState<{ src: ImageProps["src"]; failed: boolean } | null>(null);
  const direct = unoptimized || originalSource === src || (typeof src === "string" && /^https?:\/\//.test(src));
  const prepared = typeof src === "string" && homepageImages.sources.includes(src);
  const settled = settledImage?.src === src;
  const failed = Boolean(settled && settledImage?.failed);
  return <><Image {...props} src={src} unoptimized={direct} loader={loader ?? (prepared ? homepageLoader : undefined)} onLoad={event => {
    if (showLoading) setSettledImage({ src, failed: false });
    onLoad?.(event);
  }} onError={event => {
    if (!direct) {
      setOriginalSource(src);
      return;
    }
    if (showLoading) setSettledImage({ src, failed: true });
    onError?.(event);
  }} />
    {showLoading && (!settled || failed) && <ImageLoadingIndicator tone={loadingTone} failed={failed} />}
  </>;
}
