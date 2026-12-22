import Image from "next/image";
import Link from "next/link";

import { AdminIcon } from "@/components/admin/admin-icons";
import { AdminToggleForm } from "@/components/admin/admin-table-controls";
import { AdminActionMenu, AdminBadge, AdminEmptyState, AdminFilter, AdminPageHeader, AdminSearch, AdminTableShell } from "@/components/admin/admin-ui";
import { AdminSuccessToast } from "@/components/admin/admin-success-toast";
import { ProductEditorModal } from "@/components/admin/product-editor-modal";
import { ProductDeleteForm } from "@/components/admin/product-delete-form";
import { ProductBulkSelection, ProductSelectionCheckbox } from "@/components/admin/product-bulk-selection";
import listStyles from "@/components/admin/admin-list.module.css";
import { mediaUrl } from "@/lib/media";
import { productPageLinks, productPageNumber } from "@/lib/products/pagination";
import { surfaceKey, surfaceLabel } from "@/lib/products/surfaces";
import { archiveProduct, toggleProductFeatured, toggleProductPublished } from "@/server/admin/product-actions";
import { getProductEditorData, type ProductEditorData } from "@/server/admin/product-editor-data";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

type Query = Readonly<{ q?: string; status?: string; collection?: string; surface?: string; featured?: string; page?: string; editor?: string; error?: string; archived?: string; deleted?: string; saved?: string }>;
const PAGE_SIZE = 25;
const states = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

function validState(value: string | undefined): (typeof states)[number] | null { return states.find((state) => state === value) ?? null; }
function validFeatured(value: string | undefined) { return value === "yes" || value === "no" ? value : null; }
function cleanId(value: string | undefined) { return typeof value === "string" ? value.trim().slice(0, 64) : ""; }
function imageUrl(key: string | undefined) { if (!key) return null; try { return mediaUrl(key); } catch { return null; } }
function tone(state: (typeof states)[number]) { return state === "PUBLISHED" ? "success" : state === "ARCHIVED" ? "danger" : "warning"; }
function productsHref(parameters: Record<string, string | undefined>) { const values = new URLSearchParams(); Object.entries(parameters).forEach(([key, value]) => { if (value) values.set(key, value); }); const suffix = values.toString(); return suffix ? `/admin/products?${suffix}` : "/admin/products"; }

export default async function AdminProductsPage({ searchParams }: Readonly<{ searchParams: Promise<Query> }>) {
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const status = validState(query.status);
  const collectionId = cleanId(query.collection);
  const surface = surfaceKey(typeof query.surface === "string" ? query.surface.slice(0, 100) : "");
  const featured = validFeatured(query.featured);
  const editorId = cleanId(query.editor);
  const requestedPage = productPageNumber(typeof query.page === "string" ? query.page : null);
  let unavailable = false;
  let products: Awaited<ReturnType<typeof readProducts>>["products"] = [];
  let total = 0;
  let page = 1;
  let totalPages = 1;
  let filters: Awaited<ReturnType<typeof readFilters>> = { collections: [], surfaces: [] };
  let editorData: ProductEditorData | null = null;
  let editorIssue = "";

  try {
    filters = await readFilters();
    const surfaceIds = surface ? filters.surfaces.find(item => item.key === surface)?.ids ?? [] : null;
    const result = await readProducts(search, status, collectionId, featured, requestedPage, surfaceIds);
    ({ products, total, page, totalPages } = result);
  }
  catch (error) { console.error("Admin Products could not be loaded", error); unavailable = true; }

  if (editorId) {
    try {
      editorData = await getProductEditorData(editorId === "new" ? undefined : editorId);
      if (editorId !== "new" && !editorData.product) { editorData = null; editorIssue = "The selected Product no longer exists."; }
    } catch (error) { console.error("Product editor data could not be loaded", error); editorIssue = "The Product editor is temporarily unavailable. No changes have been made."; }
  }

  const preserved = { q: search || undefined, status: status ?? undefined, collection: collectionId || undefined, surface: surface || undefined, featured: featured ?? undefined, page: page > 1 ? String(page) : undefined };
  const listHref = productsHref(preserved);
  const editorHref = (id: string) => productsHref({ ...preserved, editor: id });
  const pageHref = (target: number) => productsHref({ ...preserved, page: target > 1 ? String(target) : undefined });
  const pagination = totalPages > 1 && !unavailable ? <nav className={listStyles.pagination} aria-label="Product list pages">
    {page > 1 ? <Link prefetch={false} href={pageHref(page - 1)} rel="prev">Previous</Link> : <span aria-disabled="true">Previous</span>}
    {productPageLinks(page, totalPages).map((number, index) => number === "gap"
      ? <span className={listStyles.paginationGap} key={`gap-${index}`} aria-hidden="true">…</span>
      : <Link prefetch={false} key={number} href={pageHref(number)} aria-label={`Page ${number}`} aria-current={number === page ? "page" : undefined}>{number}</Link>)}
    {page < totalPages ? <Link prefetch={false} href={pageHref(page + 1)} rel="next">Next</Link> : <span aria-disabled="true">Next</span>}
  </nav> : null;

  return <main className={listStyles.page}>
    <AdminPageHeader eyebrow="Catalog" title="Products" description="Manage your product catalogue." action={<Link prefetch={false} className={listStyles.primaryButton} data-add-product href={editorHref("new")}><AdminIcon name="plus" />Add product</Link>} />

    <p><Link href="/admin/products/hero">Manage Products hero carousel</Link></p>

    {query.error && !editorId ? <p className={listStyles.notice} role="alert">{query.error.slice(0, 240)}</p> : null}
    {query.archived ? <p className={`${listStyles.notice} ${listStyles.success}`} role="status">Product archived and removed from public Product routes.</p> : null}
    {query.deleted ? <p className={`${listStyles.notice} ${listStyles.success}`} role="status">Selected product(s) permanently deleted. Enquiry records and shared media were preserved.</p> : null}
    {unavailable ? <p className={listStyles.notice} role="alert">Products are unavailable. No changes have been made.</p> : null}
    {editorIssue ? <p className={listStyles.notice} role="alert">{editorIssue}</p> : null}
    {query.saved === "1" ? <AdminSuccessToast className={listStyles.toast} detail="The catalogue and public Product routes were updated." returnHref={listHref} title="Product saved." /> : null}

    <form className={listStyles.filters}>
      <AdminSearch label="Search Products" defaultValue={search} placeholder="Search by product name, code or slug" />
      <AdminFilter label="Filter by Collection" name="collection" defaultValue={collectionId}><option value="">All collections</option>{filters.collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</AdminFilter>
      <AdminFilter label="Filter by surface" name="surface" defaultValue={surface}><option value="">All surfaces</option>{surface && !filters.surfaces.some(item => item.key === surface) ? <option value={surface}>{surfaceLabel(surface)} (unavailable)</option> : null}{filters.surfaces.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</AdminFilter>
      <AdminFilter label="Filter by status" name="status" defaultValue={status ?? ""}><option value="">All statuses</option>{states.map((item) => <option key={item} value={item}>{item.toLowerCase()}</option>)}</AdminFilter>
      <AdminFilter label="Filter by Featured state" name="featured" defaultValue={featured ?? ""}><option value="">Featured: all</option><option value="yes">Featured</option><option value="no">Not featured</option></AdminFilter>
      <button type="submit">Apply</button><Link className={listStyles.reset} href="/admin/products">Reset</Link>
    </form>

    <div className={listStyles.results}><span>{total ? <>Showing <strong>{(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + products.length}</strong> of <strong>{total}</strong> products</> : "0 products"}</span><span>Page {page} of {totalPages} · {PAGE_SIZE} per page</span></div>
    {pagination}
    {!unavailable ? <ProductBulkSelection key={`${listHref}:${products.map(product => product.id).join(",")}`} ids={products.map(product => product.id)} returnHref={listHref}><AdminTableShell><div className={listStyles.tableScroll}><table className={listStyles.table}>
      <thead><tr><th><ProductSelectionCheckbox /></th><th>Product</th><th>Collections</th><th>Surfaces</th><th>Status</th><th>Published</th><th>Featured</th><th>Updated</th><th><span className={listStyles.visuallyHidden}>Actions</span></th></tr></thead>
      <tbody>{products.length ? products.map((product) => {
        const src = imageUrl(product.previewMedia?.storageKey ?? product.primaryTexture?.storageKey ?? product.images[0]?.media.storageKey);
        return <tr key={product.id}>
          <td><ProductSelectionCheckbox id={product.id} name={product.name} /></td>
          <td><span className={listStyles.productCell}><span className={listStyles.thumb}>{src ? <Image alt="" fill sizes="42px" src={src} unoptimized={!src.startsWith("/")} /> : <i>IMG</i>}</span><span className={listStyles.identity}><strong>{product.name}</strong><small>{product.code || `/${product.slug}`}</small></span></span></td>
          <td><span className={listStyles.truncate}>{product.collections.map((item) => item.collection.name).join(", ") || "Unassigned"}</span></td>
          <td>{product.attributes.map(item => item.value.label).join(", ") || "Unassigned"}</td>
          <td><AdminBadge tone={tone(product.state)}>{product.state.toLowerCase()}</AdminBadge></td>
          <td className={listStyles.toggleCell}><AdminToggleForm returnHref={listHref} action={toggleProductPublished} checked={product.state === "PUBLISHED"} disabled={product.state === "ARCHIVED"} id={product.id} label={`${product.state === "PUBLISHED" ? "Move" : "Publish"} ${product.name}${product.state === "PUBLISHED" ? " to Draft" : ""}`} /></td>
          <td className={listStyles.toggleCell}><AdminToggleForm returnHref={listHref} action={toggleProductFeatured} checked={product.isFeatured} id={product.id} label={`${product.isFeatured ? "Remove" : "Mark"} ${product.name} ${product.isFeatured ? "from" : "as"} Featured`} /></td>
          <td><time className={listStyles.updated} dateTime={product.updatedAt.toISOString()}>{product.updatedAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</time></td>
          <td className={listStyles.menuCell}><AdminActionMenu label={`Actions for ${product.name}`}><Link prefetch={false} href={editorHref(product.id)}>Edit</Link>{product.state === "PUBLISHED" ? <Link prefetch={false} href={`/products/${product.slug}`} target="_blank">View product</Link> : null}{product.state !== "ARCHIVED" ? <form action={archiveProduct}><input name="id" type="hidden" value={product.id} /><input name="returnHref" type="hidden" value={listHref} /><button type="submit">Archive</button></form> : null}<ProductDeleteForm id={product.id} name={product.name} returnHref={listHref} /></AdminActionMenu></td>
        </tr>;
      }) : <tr className={listStyles.emptyRow}><td colSpan={9}><AdminEmptyState title="No Products found.">Add the first Product or adjust the current search and filters.</AdminEmptyState></td></tr>}</tbody>
    </table></div></AdminTableShell></ProductBulkSelection> : null}
    {pagination}
    {editorData ? <ProductEditorModal data={editorData} error={query.error?.slice(0, 240)} returnHref={listHref} /> : null}
  </main>;
}

async function readFilters() {
  const db = getDb();
  const [collections, values] = await Promise.all([
    db.collection.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.attributeValue.findMany({ where: { definition: { kind: "SURFACE" } }, select: { id: true, label: true }, orderBy: { label: "asc" } }),
  ]);
  const groups = new Map<string, { key: string; label: string; ids: string[] }>();
  for (const value of values) {
    const key = surfaceKey(value.label);
    if (!key) continue;
    const group = groups.get(key) ?? { key, label: surfaceLabel(value.label), ids: [] };
    group.ids.push(value.id);
    groups.set(key, group);
  }
  return { collections, surfaces: [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)) };
}

async function readProducts(search: string, status: (typeof states)[number] | null, collectionId: string, featured: "yes" | "no" | null, requestedPage: number, surfaceIds: string[] | null) {
  const db = getDb();
  const where = {
      ...(surfaceIds !== null ? { attributes: { some: { valueId: { in: surfaceIds } } } } : {}),
      ...(status ? { state: status } : {}), ...(collectionId ? { collections: { some: { collectionId } } } : {}), ...(featured ? { isFeatured: featured === "yes" } : {}),
      ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { code: { contains: search, mode: "insensitive" as const } }, { slug: { contains: search, mode: "insensitive" as const } }] } : {}),
  };
  const total = await db.product.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const products = await db.product.findMany({
    where,
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: {
      id: true, name: true, slug: true, code: true, state: true, isFeatured: true, updatedAt: true,
      collections: { orderBy: { sortOrder: "asc" }, select: { collection: { select: { name: true } } } },
      attributes: { where: { value: { definition: { kind: "SURFACE" } } }, select: { value: { select: { label: true } } } },
      previewMedia: { select: { storageKey: true } }, primaryTexture: { select: { storageKey: true } },
      images: { where: { media: { approved: true } }, orderBy: { sortOrder: "asc" }, take: 1, select: { media: { select: { storageKey: true } } } },
    },
  });
  return { products, total, page, totalPages };
}
