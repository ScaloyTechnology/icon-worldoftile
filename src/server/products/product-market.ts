import "server-only";
import { cache } from "react";

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/server/db";
import type { ProductMarket } from "@/types/products";

// Use the existing CMS persistence, with one record per product so concurrent
// edits to different products never overwrite each other's market selection.
const page = "product-markets";
const marketSchema = z.enum(["DOMESTIC", "EXPORT"]);
// Older records contain a single market. Normalize both formats on read.
const payloadSchema = z.union([
  z.object({ markets: z.array(marketSchema).min(1).max(2) }).transform(({ markets }) => markets),
  z.object({ market: marketSchema }).transform(({ market }) => [market]),
]);

// Only market keys are read here, never product/media records. Missing or
// invalid legacy metadata retains the existing Domestic default.
export const productMarketWhere = cache(async (market: ProductMarket): Promise<Prisma.ProductWhereInput> => {
  const sections = await getDb().siteSection.findMany({
    where: { page },
    select: { key: true, content: { where: { locale: "en" }, take: 1, select: { payload: true } } },
  });
  const ids = sections.flatMap(section => {
    const parsed = payloadSchema.safeParse(section.content[0]?.payload);
    if (!parsed.success) return [];
    return (market === "EXPORT" ? parsed.data.includes("EXPORT") : !parsed.data.includes("DOMESTIC")) ? [section.key] : [];
  });
  return { id: market === "EXPORT" ? { in: ids } : { notIn: ids } };
});

export async function getProductMarkets(productIds: readonly string[]): Promise<Map<string, ProductMarket[]>> {
  if (!productIds.length) return new Map();
  const sections = await getDb().siteSection.findMany({
    where: { page, key: { in: [...productIds] } },
    select: { key: true, content: { where: { locale: "en" }, take: 1, select: { payload: true } } },
  });
  const markets = new Map<string, ProductMarket[]>();
  for (const section of sections) {
    const parsed = payloadSchema.safeParse(section.content[0]?.payload);
    if (parsed.success) markets.set(section.key, parsed.data);
  }
  return markets;
}

export async function saveProductMarket(tx: Prisma.TransactionClient, productId: string, markets: ProductMarket[]) {
  const section = await tx.siteSection.upsert({
    where: { page_key: { page, key: productId } },
    create: { page, key: productId, state: "PUBLISHED", sortOrder: 0 },
    update: { state: "PUBLISHED" },
    select: { id: true },
  });
  await tx.siteContent.upsert({
    where: { sectionId_locale: { sectionId: section.id, locale: "en" } },
    create: { sectionId: section.id, locale: "en", payload: { markets }, version: 1 },
    update: { payload: { markets }, version: { increment: 1 } },
  });
}

export async function deleteProductMarket(tx: Prisma.TransactionClient, productId: string) {
  await deleteProductMarkets(tx, [productId]);
}

export async function deleteProductMarkets(tx: Prisma.TransactionClient, productIds: readonly string[]) {
  const sections = await tx.siteSection.findMany({
    where: { page, key: { in: [...productIds] } }, select: { id: true },
  });
  const sectionIds = sections.map(section => section.id);
  if (!sectionIds.length) return;
  await tx.siteContent.deleteMany({ where: { sectionId: { in: sectionIds } } });
  await tx.siteSection.deleteMany({ where: { id: { in: sectionIds } } });
}
