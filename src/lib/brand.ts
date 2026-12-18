import type { SiteLogo } from "@/types/contact-settings";

// Reuse the exact supplied artwork as a cacheable asset instead of embedding
// the large image in every client bundle. The SVG crops transparent margins and
// provides black ink for the existing light/dark theme filters.

export const BRAND_LOGO: SiteLogo = {
  mediaId: "",
  src: "/brand/icon-new-logo.svg",
  alt: "ICON — World of Tile",
  width: 2498,
  height: 2566,
};

// Older CMS logo selections belong to the previous identity. Newly saved
// selections can still override the public logo through the branding editor.
export const BRAND_VERSION = 1;
