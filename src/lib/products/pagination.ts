import type { ProductDiscoveryState } from "./filter-products";
import type { ProductDiscoveryData } from "@/types/products";

export const PRODUCT_PAGE_SIZE = 24;
export type ProductSearchParams = Record<string, string | string[] | undefined>;
export type PaginatedProducts = ProductDiscoveryData & {
  state: ProductDiscoveryState;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  unavailable?: boolean;
};

export function productSearchParams(values: ProductSearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  return params;
}

export function productPageNumber(value: string | null) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100000) : 1;
}

export function productPageLinks(page: number, total: number): (number | "gap")[] {
  const pages = [...new Set([1, total, page - 1, page, page + 1].filter(value => value > 0 && value <= total))].sort((a, b) => a - b);
  return pages.flatMap((value, index) => {
    const previousPage = pages[index - 1];
    return previousPage !== undefined && value - previousPage > 1 ? ["gap" as const, value] : [value];
  });
}
