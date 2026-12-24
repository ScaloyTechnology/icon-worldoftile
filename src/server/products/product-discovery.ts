import "server-only";

import { cache } from "react";
import { productCollections, products } from "@/content/products";
import { clientSurfaceTaxonomy } from "@/content/product-taxonomy";
import { managedProductFilterTaxonomy } from "@/lib/products/product-filter-taxonomy";
import { isPublicSurface, surfaceKey } from "@/lib/products/surfaces";
import { getPublicCollections } from "@/server/collections/public-collections";
import { getDb } from "@/server/db";
import { mapProductRow, productListInclude } from "./product-mapper";
import { getProductMarkets } from "./product-market";
import type { HomeMedia } from "@/types/home";
import type { Product, ProductCollection, ProductDiscoveryData, ProductFilterGroup, ProductFilterKey, ProductMarket } from "@/types/products";

const filterDefinitions: readonly [ProductFilterKey, string, string, string][] = [
  ["applications", "Application", "application", "Published application mappings."],
  ["looks", "Look & feel", "look", "Published visual classifications."],
  ["colors", "Colours", "colour", "Published colour classifications."],
  ["sizes", "Size", "size", "Published product dimensions."],
  ["thicknesses", "Thickness", "thickness", "Available product thicknesses in millimetres."],
  ["surfaces", "Surface", "surface", "Published surface classifications."],
];

const requestedOptions: Partial<Record<ProductFilterKey, readonly string[]>> = Object.fromEntries(
  managedProductFilterTaxonomy.map((filter) => [filter.key, filter.options]),
);

function filtersFrom(publicProducts: readonly Product[]): readonly ProductFilterGroup[] {
  return filterDefinitions.map(([key, label, param, description]) => {
    const requested = key === "surfaces" ? clientSurfaceTaxonomy : requestedOptions[key] ?? [];
    const discovered = publicProducts.flatMap((product) => product[key]);
    const optionKey = (value: string) => key === "surfaces" ? surfaceKey(value) : value.toLocaleLowerCase();
    const requestedKeys = new Set(requested.map(optionKey));
    const discoveredExtras = [...new Map(discovered
      .filter((value) => !requestedKeys.has(optionKey(value)))
      .map((value) => [optionKey(value), value])).values()].sort((a, b) => key === "thicknesses" ? parseFloat(a) - parseFloat(b) : a.localeCompare(b));
    const values = [...requested, ...discoveredExtras].filter(value => key !== "surfaces" || isPublicSurface(value));
    return { key, label, param, description, options: values.map((value) => ({ value, label: value })) };
  });
}

export const fallbackProductDiscovery: ProductDiscoveryData = {
  products, collections: productCollections, filterGroups: filtersFrom(products),
  source: "development-fallback",
};

function collectionMedia(image: HomeMedia | null, name: string): HomeMedia {
  return image ?? { src: null, alt: name, placeholderLabel: name, tone: "stone" };
}

async function readDatabase(): Promise<ProductDiscoveryData> {
  const [rows, publicCollections] = await Promise.all([
    getDb().product.findMany({
      where: { state: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: productListInclude,
    }),
    getPublicCollections(),
  ]);
  const markets = await getProductMarkets(rows.map(row => row.id));
  const mapped = rows.flatMap((row, index) => {
    const product = mapProductRow(row, index);
    return product ? [{ ...product, markets: markets.get(row.id) ?? ["DOMESTIC" as const] }] : [];
  });
  const collections: ProductCollection[] = publicCollections.collections.map((collection) => ({
    id: collection.id, slug: collection.slug, name: collection.name,
    description: collection.description, media: collectionMedia(collection.image, collection.name),
    featured: collection.featured,
  }));
  return { products: mapped, collections, filterGroups: filtersFrom(mapped), source: "database" };
}

export const getProductDiscovery = cache(async (): Promise<ProductDiscoveryData> => {
  // Local development can still use the reviewed image-study preview when no
  // database is configured. A configured but empty production DB stays empty.
  if (!process.env.DATABASE_URL) return fallbackProductDiscovery;
  try {
    return await readDatabase();
  } catch (error) {
    console.error("Public products could not be loaded", error);
    return { products: [], collections: [], filterGroups: filtersFrom([]), source: "database" };
  }
});

export const getProductDiscoveryForMarket = cache(async (market: ProductMarket): Promise<ProductDiscoveryData> => {
  const data = await getProductDiscovery();
  const products = data.products.filter(product => (product.markets ?? ["DOMESTIC" as const]).includes(market));
  return { ...data, products, filterGroups: filtersFrom(products) };
});
