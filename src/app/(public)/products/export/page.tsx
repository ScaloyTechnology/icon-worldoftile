import { Suspense } from "react";
import { ProductsDiscoveryExperience } from "@/components/products/products-discovery-experience";
import { ExportCatalogueRefresh } from "@/components/products/export-catalogue-refresh";
import { ContainerPackingDetails } from "@/components/products/container-packing-details";
import { getPaginatedProducts } from "@/server/products/product-pagination";
import { productPageNumber, productSearchParams, type ProductSearchParams } from "@/lib/products/pagination";
import { ProductLibrarySkeleton } from "@/components/products/product-library-skeleton";
import { breadcrumbSchema, indexable, pageMetadata, serializeSchema } from "@/lib/seo";
import styles from "./export-products.module.css";

export async function generateMetadata({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  const page = productPageNumber(productSearchParams(await searchParams).get("page"));
  return pageMetadata(page > 1 ? `Export Products — Page ${page}` : "Export Products", "Explore ICON tile surfaces for international projects.", page > 1 ? `/products/export?page=${page}` : "/products/export", true);
}
// Read the published catalogue on each request instead of serving an ISR snapshot.
export const dynamic = "force-dynamic";

export default function ExportProductsPage({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  return <main className={`products-page ${styles.page}`} id="main">
    {indexable && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSchema(breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Products", path: "/products" }, { name: "Export", path: "/products/export" }])) }} />}
    <Suspense fallback={<ProductLibrarySkeleton />}>
      <ExportProductLibrary searchParams={searchParams} />
    </Suspense>
    <ContainerPackingDetails />
  </main>;
}

async function ExportProductLibrary({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  const data = await getPaginatedProducts("EXPORT", await searchParams);
  return <>
    <ExportCatalogueRefresh />
    <ProductsDiscoveryExperience data={data} variant="export" />
  </>;
}
