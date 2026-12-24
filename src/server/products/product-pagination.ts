import "server-only";
import { cache } from "react";
import { clientSurfaceTaxonomy } from "@/content/product-taxonomy";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/server/db";
import { getPublicCollections } from "@/server/collections/public-collections";
import { managedProductFilterTaxonomy } from "@/lib/products/product-filter-taxonomy";
import { isPublicSurface, surfaceKey, surfaceLabel } from "@/lib/products/surfaces";
import { filterProducts, parseProductDiscoveryState, sortProducts } from "@/lib/products/filter-products";
import { PRODUCT_PAGE_SIZE, productPageNumber, productSearchParams, type PaginatedProducts, type ProductSearchParams } from "@/lib/products/pagination";
import type { ProductCollection, ProductDiscoveryData, ProductFilterGroup, ProductMarket } from "@/types/products";
import { fallbackProductDiscovery } from "./product-discovery";
import { mapProductRow, productListInclude } from "./product-mapper";
import { productMarketWhere } from "./product-market";

export const publicProductWhere: Prisma.ProductWhereInput = {
  state: "PUBLISHED",
  OR: [
    { previewMedia: { is: { approved: true, mimeType: { startsWith: "image/" } } } },
    { primaryTexture: { is: { approved: true, mimeType: { startsWith: "image/" } } } },
    { images: { some: { media: { approved: true, mimeType: { startsWith: "image/" } } } } },
  ],
};
export const productCardSelect = {
  id: true, slug: true, name: true, code: true, sortOrder: true, isFeatured: true, publishedAt: true,
  ...productListInclude,
} as const satisfies Prisma.ProductSelect;
const definitions = [
  ["applications", "Application", "application", "USAGE"],
  ["looks", "Look & feel", "look", "LOOK"],
  ["colors", "Colours", "colour", "COLOUR"],
  ["sizes", "Size", "size", null],
  ["thicknesses", "Thickness", "thickness", null],
  ["surfaces", "Surface", "surface", "SURFACE"],
] as const;

// Request-scoped caching: admin edits are visible on the next request without
// a second, independently invalidated persistent catalogue cache.
const readCatalogue = cache(async (market?: ProductMarket) => {
  if (!process.env.DATABASE_URL) return fallbackProductDiscovery;
  const db = getDb();
  const where: Prisma.ProductWhereInput = { AND: [publicProductWhere, market ? await productMarketWhere(market) : {}] };
  const [publicCollections, attributes, sizes, thicknesses] = await Promise.all([
    getPublicCollections(),
    db.attributeValue.findMany({ where: { definition: { filterable: true }, products: { some: { product: where } } }, select: { label: true, definition: { select: { kind: true } } }, orderBy: { sortOrder: "asc" } }),
    db.size.findMany({ where: { variants: { some: { product: where } } }, select: { label: true }, orderBy: [{ widthMm: "asc" }, { lengthMm: "asc" }] }),
    db.productVariant.groupBy({ by: ["thicknessMm"], where: { product: where, thicknessMm: { not: null } }, orderBy: { thicknessMm: "asc" } }),
  ]);
  const collections: ProductCollection[] = publicCollections.collections.map(item => ({
    id: item.id, slug: item.slug, name: item.name, description: item.description, featured: item.featured,
    media: item.image ?? { src: null, alt: item.name, placeholderLabel: item.name, tone: "stone" },
  }));
  const filterGroups: ProductFilterGroup[] = definitions.map(([key, label, param, kind]) => {
    const defaults = key === "surfaces" ? clientSurfaceTaxonomy : managedProductFilterTaxonomy.find(group => group.key === key)?.options ?? [];
    const discovered = key === "sizes" ? sizes.map(item => item.label) : key === "thicknesses"
      ? thicknesses.map(item => `${Number(item.thicknessMm)} mm`) : attributes.filter(item => item.definition.kind === kind).map(item => item.label);
    const labels = new Map<string, string>();
    for (const value of [...defaults, ...discovered]) {
      if (key === "surfaces" && !isPublicSurface(value)) continue;
      const normalized = key === "surfaces" ? surfaceKey(value) : value.toLowerCase();
      if (!labels.has(normalized)) labels.set(normalized, key === "surfaces" ? surfaceLabel(value) : value);
    }
    const options = [...labels.values()];
    return { key, label, param, description: `Available ${label.toLowerCase()}.`, options: options.map(value => ({ value, label: value })) };
  });
  return { products: [], collections, filterGroups, source: "database" as const };
});

export const getProductCatalogue = cache(async (market?: ProductMarket): Promise<ProductDiscoveryData & { unavailable?: boolean }> => {
  try { return await readCatalogue(market); }
  catch (error) {
    console.error("Product catalogue metadata unavailable", error);
    return { products: [], collections: [], filterGroups: fallbackProductDiscovery.filterGroups, source: "database", unavailable: true };
  }
});

export async function getPaginatedProducts(market: ProductMarket, search: ProductSearchParams): Promise<PaginatedProducts> {
  const params = productSearchParams(search);
  try {
    const catalogue = await getProductCatalogue(market);
    if (catalogue.unavailable) throw new Error("Catalogue metadata is unavailable");
    const parsed = parseProductDiscoveryState(params, market === "EXPORT" ? [] : catalogue.filterGroups, market === "EXPORT" ? [] : catalogue.collections);
    const state = market === "EXPORT" ? { ...parsed, sort: "featured" as const } : parsed;
    const requestedPage = productPageNumber(params.get("page"));
    if (!process.env.DATABASE_URL) {
      const matching = sortProducts(filterProducts(catalogue.products.filter(product => (product.markets ?? ["DOMESTIC"]).includes(market)), state.filters, state.collectionId, state.query), state.sort);
      const totalPages = Math.max(1, Math.ceil(matching.length / PRODUCT_PAGE_SIZE));
      const page = Math.min(requestedPage, totalPages);
      return { ...catalogue, products: matching.slice((page - 1) * PRODUCT_PAGE_SIZE, page * PRODUCT_PAGE_SIZE), state, total: matching.length, page, pageSize: PRODUCT_PAGE_SIZE, totalPages };
    }
    const and: Prisma.ProductWhereInput[] = [publicProductWhere, await productMarketWhere(market)];
    if (state.collectionId) and.push({ collections: { some: { collectionId: state.collectionId, collection: { state: "PUBLISHED" } } } });
    for (const [key, , , kind] of definitions) {
      if (!kind || !state.filters[key].length) continue;
      if (key === "surfaces") {
        // Resolve the small vocabulary, then filter products in SQL by IDs.
        // FullBody, fullbody and Full body remain editable under their original labels.
        const selected = new Set(state.filters.surfaces.map(surfaceKey));
        const values = await getDb().attributeValue.findMany({
          where: { definition: { kind: "SURFACE", filterable: true } }, select: { id: true, label: true },
        });
        const ids = values.filter(value => selected.has(surfaceKey(value.label))).map(value => value.id);
        and.push({ attributes: { some: { valueId: { in: ids } } } });
      } else {
        and.push({ attributes: { some: { value: { definition: { kind, filterable: true }, label: { in: state.filters[key], mode: "insensitive" } } } } });
      }
    }
    if (state.filters.sizes.length || state.filters.thicknesses.length) and.push({ variants: { some: {
      ...(state.filters.sizes.length ? { size: { label: { in: state.filters.sizes, mode: "insensitive" as const } } } : {}),
      ...(state.filters.thicknesses.length ? { thicknessMm: { in: state.filters.thicknesses.map(value => parseFloat(value)).filter(Number.isFinite) } } : {}),
    } } });
    for (const term of state.query.split(/\s+/).filter(Boolean)) {
      const contains = { contains: term, mode: "insensitive" as const };
      const matchingThicknesses = catalogue.filterGroups.find(group => group.key === "thicknesses")?.options.filter(option => option.value.toLowerCase().includes(term.toLowerCase())).map(option => parseFloat(option.value)) ?? [];
      and.push({ OR: [
        { name: contains }, { code: contains }, { description: contains },
        { collections: { some: { collection: { state: "PUBLISHED", name: contains } } } },
        { attributes: { some: { value: { label: contains, definition: { OR: [{ kind: "MATERIAL" }, { filterable: true, kind: { in: ["COLOUR", "LOOK"] } }] } } } } },
        { variants: { some: { size: { label: contains } } } },
        ...(matchingThicknesses.length ? [{ variants: { some: { thicknessMm: { in: matchingThicknesses } } } }] : []),
      ] });
    }
    const where: Prisma.ProductWhereInput = { AND: and };
    const orderBy: Prisma.ProductOrderByWithRelationInput[] = state.sort === "name" ? [{ name: "asc" }, { id: "asc" }]
      : [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }, { id: "asc" }];
    const result = await getDb().$transaction(async tx => {
      const total = await tx.product.count({ where });
      const totalPages = Math.max(1, Math.ceil(total / PRODUCT_PAGE_SIZE));
      const page = Math.min(requestedPage, totalPages);
      const rows = await tx.product.findMany({ where, select: productCardSelect, orderBy, take: PRODUCT_PAGE_SIZE, skip: (page - 1) * PRODUCT_PAGE_SIZE });
      const products = rows.flatMap((row, index) => {
        // Descriptions are searchable in SQL but never transferred with cards.
        const product = mapProductRow({ ...row, description: null }, index);
        return product ? [{ ...product, keywords: undefined }] : [];
      });
      return { products, total, totalPages, page };
    }, { isolationLevel: "RepeatableRead" });
    return { ...catalogue, ...result, state, pageSize: PRODUCT_PAGE_SIZE };
  } catch (error) {
    console.error("Product page could not be loaded", error);
    return { products: [], collections: [], filterGroups: [], source: "database", state: parseProductDiscoveryState(params, [], []), page: 1, total: 0, totalPages: 1, pageSize: PRODUCT_PAGE_SIZE, unavailable: true };
  }
}
