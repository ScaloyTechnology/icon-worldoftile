import homepageFinishes from "@/content/homepage-finishes.json";

/** Public finishes supplied in surface fetch images; product assignments stay data-driven. */
export const clientSurfaceTaxonomy: readonly string[] = homepageFinishes.map(finish => finish.name);
