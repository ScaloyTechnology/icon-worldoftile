"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { mediaUrl } from "@/lib/media";
import { productPageNumber } from "@/lib/products/pagination";
import { requireAdmin } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { deleteProductMarket, deleteProductMarkets, saveProductMarket } from "@/server/products/product-market";

const id = z.string().min(1).max(64);
const optionalId = z.string().max(64);
const toggleTarget = z.enum(["on", "off"]);
const variantSchema = z.array(z.object({ id: id.nullable(), sizeId: id, sku: z.string().trim().max(100), thicknessMm: z.union([z.string(), z.number()]).transform(String) })).max(500);
const productSchema = z.object({
  markets: z.array(z.enum(["DOMESTIC", "EXPORT"])).min(1).max(2),
  id: optionalId, name: z.string().trim().min(1).max(160), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
  code: z.string().trim().max(100),
  collectionIds: z.array(id).max(50), attributeValueIds: z.array(id).max(150),
  previewMediaId: optionalId, primaryTextureId: optionalId, galleryIds: z.array(id).max(40), variants: variantSchema,
  state: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]), isFeatured: z.boolean(), homepageHeroEligible: z.boolean(), sortOrder: z.coerce.number().int().min(0).max(100000),
  seoTitle: z.string().trim().max(160), seoDescription: z.string().trim().max(320), seoImageId: optionalId, seoNoIndex: z.boolean(),
});

function value(form: FormData, name: string) { const item = form.get(name); return typeof item === "string" ? item : ""; }
function values(form: FormData, name: string) { return [...new Set(form.getAll(name).filter((item): item is string => typeof item === "string" && item.length > 0))]; }
function jsonValue(source: string): unknown { try { return JSON.parse(source); } catch { return null; } }
function productListUrl(form: FormData, updates: Record<string, string>) {
  // Keep only list parameters; never redirect to a submitted external URL.
  const requested = new URLSearchParams(value(form, "returnHref").split("?")[1] ?? "");
  const query = new URLSearchParams();
  for (const key of ["q", "status", "collection", "surface", "featured"]) {
    const entry = requested.get(key);
    if (entry) query.set(key, entry.slice(0, 100));
  }
  const page = productPageNumber(requested.get("page"));
  if (page > 1) query.set("page", String(page));
  for (const [key, entry] of Object.entries(updates)) query.set(key, entry);
  return `/admin/products?${query}`;
}
function publicPaths(slug: string, oldSlug?: string | null) {
  revalidatePath("/products/export");
  revalidatePath("/products"); revalidatePath(`/products/${slug}`); revalidatePath("/");
  if (oldSlug && oldSlug !== slug) revalidatePath(`/products/${oldSlug}`);
}

export async function saveProduct(form: FormData): Promise<void> {
  await requireAdmin();
  const editorUrl = (idValue: string, error: string) => productListUrl(form, { editor: idValue || "new", error });
  const intent = value(form, "intent");
  const requestedState = intent === "draft" ? "DRAFT" : intent === "publish" ? "PUBLISHED" : value(form, "state");
  const parsed = productSchema.safeParse({
    markets: values(form, "market"),
    id: value(form, "id"), name: value(form, "name"), slug: value(form, "slug"), code: value(form, "code"),
    collectionIds: values(form, "collectionId"), attributeValueIds: values(form, "attributeValueId"),
    previewMediaId: value(form, "previewMediaId"), primaryTextureId: value(form, "primaryTextureId"), galleryIds: jsonValue(value(form, "gallery")), variants: jsonValue(value(form, "variants")),
    state: requestedState, isFeatured: value(form, "isFeatured") === "on", homepageHeroEligible: value(form, "homepageHeroEligible") === "on", sortOrder: value(form, "sortOrder"),
    seoTitle: value(form, "seoTitle"), seoDescription: value(form, "seoDescription"), seoImageId: value(form, "seoImageId"), seoNoIndex: value(form, "seoNoIndex") === "on",
  });
  const submittedId = value(form, "id");
  if (!parsed.success) redirect(editorUrl(submittedId, parsed.error.issues.some(issue => issue.path[0] === "markets")
    ? "Select at least one catalogue: Domestic, Export, or both." : "Check the required fields and relationship values."));
  const input = parsed.data;
  if (input.slug === "export") redirect(editorUrl(input.id, 'The slug "export" is reserved for the Export catalogue. Choose a product-specific slug.'));
  const uniqueVariants = new Set(input.variants.map((item) => item.sizeId));
  if (uniqueVariants.size > 50) redirect(editorUrl(input.id, "Select up to 50 sizes per product."));
  const thicknesses = input.variants.map((item) => item.thicknessMm.trim()).filter(Boolean);
  if (thicknesses.some((item) => !Number.isFinite(Number(item)) || Number(item) <= 0)) redirect(editorUrl(input.id, "Variant thickness must be a positive number."));
  const combinations = new Set(input.variants.map(item => `${item.sizeId}:${item.thicknessMm.trim() ? Number(item.thicknessMm) : "unspecified"}`));
  if (combinations.size !== input.variants.length) redirect(editorUrl(input.id, "Select each size and thickness combination only once."));
  const submittedVariantIds = input.variants.flatMap(item => item.id ?? []);
  if (new Set(submittedVariantIds).size !== submittedVariantIds.length) redirect(editorUrl(input.id, "Each existing variant can be assigned only once."));

  let oldSlug: string | null = null;
  try {
    const db = getDb();
    const [collectionCount, attributeCount, sizeCount] = await Promise.all([
      db.collection.count({ where: {
        id: { in: input.collectionIds },
        OR: input.id ? [{ state: "PUBLISHED" as const }, { products: { some: { productId: input.id } } }] : [{ state: "PUBLISHED" as const }],
      } }), db.attributeValue.count({ where: { id: { in: input.attributeValueIds } } }),
      db.size.count({ where: { id: { in: input.variants.map((item) => item.sizeId) } } }),
    ]);
    if (collectionCount !== input.collectionIds.length) throw new Error(input.state === "PUBLISHED" ? "PUBLIC_COLLECTION" : "COLLECTION");
    if (attributeCount !== input.attributeValueIds.length) throw new Error("ATTRIBUTE");
    if (sizeCount !== uniqueVariants.size) throw new Error("SIZE");

    const mediaIds = [...new Set([input.previewMediaId, input.primaryTextureId, input.seoImageId, ...input.galleryIds].filter(Boolean))];
    const media = await db.mediaAsset.findMany({ where: { id: { in: mediaIds }, approved: true }, select: { id: true, mimeType: true, storageKey: true } });
    if (media.length !== mediaIds.length) throw new Error("MEDIA");
    const mediaById = new Map(media.map((item) => [item.id, item]));
    for (const mediaId of [input.previewMediaId, input.primaryTextureId, input.seoImageId, ...input.galleryIds]) if (mediaId && !mediaById.get(mediaId)?.mimeType.startsWith("image/")) throw new Error("IMAGE");
    for (const asset of media) { try { mediaUrl(asset.storageKey); } catch { throw new Error("MEDIA_PATH"); } }
    if (input.state === "PUBLISHED" && !input.previewMediaId) throw new Error("PUBLISHED_IMAGE");

    await db.$transaction(async (tx) => {
      const current = input.id ? await tx.product.findUnique({ where: { id: input.id }, select: { id: true, slug: true, publishedAt: true, seoId: true } }) : null;
      if (input.id && !current) throw new Error("MISSING");
      oldSlug = current?.slug ?? null;
      const scalars = {
        name: input.name, slug: input.slug, code: input.code || null,
        previewMediaId: input.previewMediaId || null, primaryTextureId: input.primaryTextureId || null, state: input.state, isFeatured: input.isFeatured,
        homepageHeroEligible: input.homepageHeroEligible, sortOrder: input.sortOrder, publishedAt: input.state === "PUBLISHED" ? current?.publishedAt ?? new Date() : current?.publishedAt ?? null,
      };
      const product = current ? await tx.product.update({ where: { id: current.id }, data: scalars }) : await tx.product.create({ data: scalars });
      await saveProductMarket(tx, product.id, input.markets);

      await tx.productCollection.deleteMany({ where: { productId: product.id } });
      if (input.collectionIds.length) await tx.productCollection.createMany({ data: input.collectionIds.map((collectionId, sortOrder) => ({ productId: product.id, collectionId, sortOrder })) });
      await tx.productAttribute.deleteMany({ where: { productId: product.id } });
      if (input.attributeValueIds.length) await tx.productAttribute.createMany({ data: input.attributeValueIds.map((valueId) => ({ productId: product.id, valueId })) });
      const existingVariants = await tx.productVariant.findMany({ where: { productId: product.id }, select: { id: true, variantKey: true } });
      const retainedIds = input.variants.flatMap((item) => item.id ?? []);
      await tx.productVariant.deleteMany({ where: { productId: product.id, id: { notIn: retainedIds } } });
      for (let index = 0; index < input.variants.length; index += 1) {
        const variant = input.variants[index];
        if (!variant) continue;
        const owned = variant.id ? existingVariants.find((item) => item.id === variant.id) : undefined;
        if (variant.id && !owned) throw new Error("VARIANT");
        // Keep existing keys and IDs; new thicknesses get independent variants.
        const variantData = { sizeId: variant.sizeId, sku: variant.sku || null, thicknessMm: variant.thicknessMm.trim() ? Number(variant.thicknessMm) : null, variantKey: owned?.variantKey ?? randomUUID(), sortOrder: index };
        if (variant.id) await tx.productVariant.update({ where: { id: variant.id }, data: variantData });
        else await tx.productVariant.create({ data: { ...variantData, productId: product.id } });
      }

      await tx.productImage.deleteMany({ where: { productId: product.id } });
      if (input.galleryIds.length) await tx.productImage.createMany({ data: input.galleryIds.map((mediaId, sortOrder) => ({ productId: product.id, mediaId, role: "gallery", sortOrder })) });
      const seoData = { title: input.seoTitle || null, description: input.seoDescription || null, socialImageKey: input.seoImageId ? mediaById.get(input.seoImageId)?.storageKey ?? null : null, noIndex: input.seoNoIndex };
      const hasSeo = Boolean(input.seoTitle || input.seoDescription || input.seoImageId || input.seoNoIndex);
      if (current?.seoId) await tx.seoMetadata.update({ where: { id: current.seoId }, data: seoData });
      else if (hasSeo) { const seo = await tx.seoMetadata.create({ data: seoData }); await tx.product.update({ where: { id: product.id }, data: { seoId: seo.id } }); }
    });
  } catch (cause) {
    console.error("Product save failed", cause);
    const code = cause instanceof Error ? cause.message : "";
    const messages: Record<string, string> = { COLLECTION: "One or more collections are unavailable.", PUBLIC_COLLECTION: "Published products can use only published collections.", ATTRIBUTE: "One or more product filter values are unavailable.", SIZE: "One or more sizes are unavailable.", MEDIA: "Upload the product images from your computer, then save again.", MEDIA_PATH: "One or more selected media assets do not have a public-safe storage key.", IMAGE: "Upload image files from your computer.", PUBLISHED_IMAGE: "Upload a main image before publishing this product.", MISSING: "This product no longer exists.", VARIANT: "A submitted variant does not belong to this product." };
    redirect(editorUrl(input.id, messages[code] ?? "The product could not be saved. Check unique slug, code, and variant SKU values."));
  }
  publicPaths(input.slug, oldSlug);
  revalidatePath("/admin/products");
  redirect(productListUrl(form, { saved: "1" }));
}

export async function archiveProduct(form: FormData): Promise<void> {
  await requireAdmin();
  const parsed = id.safeParse(value(form, "id"));
  if (!parsed.success) redirect(productListUrl(form, { error: "Invalid product." }));
  try {
    const product = await getDb().product.update({ where: { id: parsed.data }, data: { state: "ARCHIVED" }, select: { slug: true } });
    publicPaths(product.slug); revalidatePath("/admin/products");
  } catch (cause) { console.error("Product archive failed", cause); redirect(productListUrl(form, { error: "The product could not be archived." })); }
  redirect(productListUrl(form, { archived: "1" }));
}

/** Permanently remove one Product and its owned relations. Enquiries retain
 * their contact/message data through the Product relation's SetNull policy;
 * shared MediaAssets and SEO records used by a Project are preserved. */
export async function deleteProduct(form: FormData): Promise<void> {
  await requireAdmin();
  const parsed = id.safeParse(value(form, "id"));
  if (!parsed.success) redirect(productListUrl(form, { error: "Invalid product." }));

  let slug = "";
  try {
    const db = getDb();
    await db.$transaction(async tx => {
      const product = await tx.product.findUnique({
        where: { id: parsed.data },
        select: { slug: true, seoId: true, seo: { select: { project: { select: { id: true } } } } },
      });
      if (!product) throw new Error("MISSING");
      slug = product.slug;
      await deleteProductMarket(tx, parsed.data);
      await tx.product.delete({ where: { id: parsed.data } });
      if (product.seoId && !product.seo?.project) {
        await tx.seoMetadata.delete({ where: { id: product.seoId } });
      }
    });
  } catch (cause) {
    console.error("Product deletion failed", cause);
    const message = cause instanceof Error && cause.message === "MISSING"
      ? "This product no longer exists."
      : "The product could not be deleted. It may still be referenced by other catalogue data.";
    redirect(productListUrl(form, { error: message }));
  }

  publicPaths(slug);
  revalidatePath("/admin/products");
  redirect(productListUrl(form, { deleted: "1" }));
}

export async function deleteProducts(_previous: { error: string }, form: FormData): Promise<{ error: string }> {
  await requireAdmin();
  const parsed = z.array(id).min(1).max(1000).safeParse(form.getAll("id"));
  if (!parsed.success) return { error: "Select between 1 and 1000 products to delete." };
  const ids = [...new Set(parsed.data)];
  let slugs: string[] = [];
  try {
    slugs = await getDb().$transaction(async tx => {
      const products = await tx.product.findMany({
        where: { id: { in: ids } },
        select: { id: true, slug: true, seoId: true, seo: { select: { project: { select: { id: true } } } } },
      });
      if (products.length !== ids.length) throw new Error("MISSING");
      await deleteProductMarkets(tx, ids);
      // Match single-product deletion: owned relations cascade; enquiries and
      // shared media remain. The whole batch rolls back if any deletion fails.
      const deleted = await tx.product.deleteMany({ where: { id: { in: ids } } });
      if (deleted.count !== ids.length) throw new Error("MISSING");
      const seoIds = products.flatMap(product => product.seoId && !product.seo?.project ? [product.seoId] : []);
      if (seoIds.length) await tx.seoMetadata.deleteMany({ where: { id: { in: seoIds } } });
      return products.map(product => product.slug);
    }, { timeout: 20000 });
  } catch (cause) {
    console.error("Bulk product deletion failed", cause);
    return { error: cause instanceof Error && cause.message === "MISSING"
      ? "One or more selected products no longer exist. Refresh the list and select again. No products were deleted."
      : "The selected products could not be deleted. No products were deleted. Please try again." };
  }
  revalidatePath("/products");
  revalidatePath("/products/export");
  revalidatePath("/");
  slugs.forEach(slug => revalidatePath(`/products/${slug}`));
  revalidatePath("/admin/products");
  revalidatePath("/admin/sizes");
  revalidatePath("/admin/collections");
  redirect(productListUrl(form, { deleted: String(ids.length) }));
}

export async function toggleProductFeatured(form: FormData): Promise<void> {
  await requireAdmin();
  const parsed = z.object({ id, target: toggleTarget }).safeParse({ id: value(form, "id"), target: value(form, "target") });
  if (!parsed.success) redirect(productListUrl(form, { error: "Invalid Product update." }));
  try {
    const product = await getDb().product.update({ where: { id: parsed.data.id }, data: { isFeatured: parsed.data.target === "on" }, select: { slug: true } });
    publicPaths(product.slug);
    revalidatePath("/admin/products");
  } catch (cause) {
    console.error("Product Featured update failed", cause);
    redirect(productListUrl(form, { error: "The Featured setting could not be updated." }));
  }
}

export async function toggleProductPublished(form: FormData): Promise<void> {
  await requireAdmin();
  const parsed = z.object({ id, target: toggleTarget }).safeParse({ id: value(form, "id"), target: value(form, "target") });
  if (!parsed.success) redirect(productListUrl(form, { error: "Invalid Product update." }));
  let slug = "";
  try {
    const db = getDb();
    const product = await db.product.findUnique({
      where: { id: parsed.data.id },
      select: {
        slug: true, state: true, publishedAt: true,
        previewMedia: { select: { approved: true, mimeType: true, storageKey: true } },
        collections: { select: { collection: { select: { state: true } } } },
      },
    });
    if (!product) throw new Error("MISSING");
    if (product.state === "ARCHIVED") throw new Error("ARCHIVED");
    const nextState = parsed.data.target === "on" ? "PUBLISHED" : "DRAFT";
    if (nextState === "PUBLISHED") {
      if (!product.previewMedia?.approved || !product.previewMedia.mimeType.startsWith("image/")) throw new Error("IMAGE");
      try { mediaUrl(product.previewMedia.storageKey); } catch { throw new Error("IMAGE"); }
      if (product.collections.some((item) => item.collection.state !== "PUBLISHED")) throw new Error("COLLECTION");
    }
    slug = product.slug;
    await db.product.update({
      where: { id: parsed.data.id },
      data: { state: nextState, publishedAt: nextState === "PUBLISHED" ? product.publishedAt ?? new Date() : product.publishedAt },
    });
  } catch (cause) {
    console.error("Product publishing update failed", cause);
    const code = cause instanceof Error ? cause.message : "";
    const message = code === "ARCHIVED" ? "Archived Products must be restored through an explicit edit."
      : code === "IMAGE" ? "Add an approved Main Image before publishing this Product."
      : code === "COLLECTION" ? "Publish all assigned Collections before publishing this Product."
      : code === "MISSING" ? "This Product no longer exists."
      : "The Product publishing status could not be updated.";
    redirect(productListUrl(form, { error: message }));
  }
  publicPaths(slug);
  revalidatePath("/admin/products");
}
