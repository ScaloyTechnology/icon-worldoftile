import { Suspense } from "react";
import { ProductsDiscoveryExperience } from "@/components/products/products-discovery-experience";
// Tile carousel temporarily paused pending client revisions.
// import { ArchitecturalHero } from "@/components/products/architectural-hero/architectural-hero";
// import { getProductHero } from "@/server/products/product-hero-data";
import { breadcrumbSchema, indexable, pageMetadata, serializeSchema } from "@/lib/seo";
import { getPaginatedProducts } from "@/server/products/product-pagination";
import { productPageNumber, productSearchParams, type ProductSearchParams } from "@/lib/products/pagination";
import { ProductLibrarySkeleton } from "@/components/products/product-library-skeleton";

export async function generateMetadata({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  const page = productPageNumber(productSearchParams(await searchParams).get("page"));
  return pageMetadata(page > 1 ? `Products — Page ${page}` : "Products", "Explore ICON tile surfaces, material studies and collections.", page > 1 ? `/products?page=${page}` : "/products", true);
}
export const dynamic = "force-dynamic";

export default function ProductsPage({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  // Remove the hero's header overlap while the carousel is paused.
  return <main className="products-page" id="main" style={{ marginTop: 0 }}>
    <h1 className="sr-only">ICON Products</h1>
    {indexable && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSchema(breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Products", path: "/products" }])) }} />}
    {/* Tile carousel temporarily paused pending client revisions.
    <Suspense fallback={<section data-route-pending style={{ minHeight: "100svh", background: "var(--icon-charcoal-black)", color: "var(--icon-ivory)", display: "grid", placeItems: "center" }}><p role="status">Preparing the material showcase...</p></section>}><ProductHero /></Suspense>
    */}
    <Suspense fallback={<ProductLibrarySkeleton />}><ProductLibrary searchParams={searchParams} /></Suspense>
  </main>;
}

// async function ProductHero() {
//   return <ArchitecturalHero categories={await getProductHero()} />;
// }

async function ProductLibrary({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  return <ProductsDiscoveryExperience data={await getPaginatedProducts("DOMESTIC", await searchParams)} />;
}
