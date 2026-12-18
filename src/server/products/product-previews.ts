import "server-only";
import { getDb } from "@/server/db";
import { products as fallbackProducts } from "@/content/products";
import { mapProductRow } from "./product-mapper";
import { productCardSelect, publicProductWhere } from "./product-pagination";
import type { Product } from "@/types/products";

export async function getProductsBySlugs(slugs: readonly string[]): Promise<Product[]> {
  if (!process.env.DATABASE_URL) return fallbackProducts.filter(product => slugs.includes(product.slug));
  try {
    const rows = await getDb().product.findMany({
      where: { AND: [publicProductWhere, { slug: { in: [...slugs] } }] },
      select: productCardSelect, take: slugs.length,
    });
    return rows.flatMap((row, index) => mapProductRow({ ...row, description: null }, index) ?? []);
  } catch (error) { console.error("Product previews unavailable", error); return []; }
}

export async function getApplicationProductPreviews(names: readonly string[]) {
  const result = new Map<string, Product[]>();
  if (!process.env.DATABASE_URL) {
    for (const name of names) result.set(name.toLowerCase(), fallbackProducts.filter(product => product.applications.some(value => value.toLowerCase() === name.toLowerCase())).slice(0, 3));
    return result;
  }
  try {
    // Batched relation selection returns three cards per use, instead of
    // retrieving the entire catalogue or issuing one query per application.
    const values = await getDb().attributeValue.findMany({
      where: { definition: { kind: "USAGE", filterable: true }, label: { in: [...names], mode: "insensitive" } },
      select: { label: true, products: {
        where: { product: publicProductWhere }, take: 3,
        orderBy: [{ product: { sortOrder: "asc" } }, { productId: "asc" }],
        select: { product: { select: productCardSelect } },
      } },
    });
    for (const value of values) {
      const key = value.label.toLowerCase();
      const mapped = value.products.flatMap(({ product }, index) => mapProductRow({ ...product, description: null }, index) ?? []);
      result.set(key, [...new Map([...(result.get(key) ?? []), ...mapped].map(product => [product.id, product])).values()].slice(0, 3));
    }
  } catch (error) { console.error("Application product previews unavailable", error); }
  return result;
}
