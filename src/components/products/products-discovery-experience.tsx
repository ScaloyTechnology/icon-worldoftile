"use client";

import Image from "@/components/reliable-image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Arrow } from "@/components/arrow";
import {
  countProductFilters, createEmptyProductFilters,
  serializeProductDiscoveryState, toggleProductFilter,
  type ProductDiscoveryState,
} from "@/lib/products/filter-products";
import type { ProductFilterKey } from "@/types/products";
import { productPageLinks, type PaginatedProducts } from "@/lib/products/pagination";
import { ProgressiveProductImage } from "./progressive-product-image";

type Props = Readonly<{ data: PaginatedProducts; variant?: "domestic" | "export" }>;

function defaultState(): ProductDiscoveryState {
  return { filters: createEmptyProductFilters(), collectionId: null, query: "", sort: "featured" };
}

export function ProductsDiscoveryExperience({ data, variant = "domestic" }: Props) {
  const isExport = variant === "export";
  const LibraryTitle = isExport ? "h1" : "h2";
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const activeCollectionRef = useRef(0);
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<ProductDiscoveryState>(data.state);
  const stateRef = useRef(state);
  const [queryInput, setQueryInput] = useState(data.state.query);
  const [openMenu, setOpenMenu] = useState<ProductFilterKey | "collection" | null>(null);
  const [activeCollectionIndex, setActiveCollectionIndex] = useState(0);

  const commit = useCallback((next: ProductDiscoveryState, mode: "push" | "replace" = "push") => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = null;
    stateRef.current = next;
    setState(next);
    const query = serializeProductDiscoveryState(next, data.filterGroups, data.collections);
    startTransition(() => router[mode](`${pathname}${query ? `?${query}` : ""}#product-library`, { scroll: false }));
  }, [data.collections, data.filterGroups, pathname, router]);

  useEffect(() => {
    // An earlier response can arrive while the next search is still debouncing.
    // Preserve that input until its own navigation has been requested.
    const next = searchTimer.current ? { ...data.state, query: stateRef.current.query } : data.state;
    stateRef.current = next;
    setState(next);
    if (!searchTimer.current) setQueryInput(data.state.query);
  }, [data.state]);

  useEffect(() => {
    const section = rootRef.current?.querySelector<HTMLElement>(".products-collections");
    if (!section || data.collections.length < 2) return;
    let frame = 0;
    let visible = false;
    const manual = window.matchMedia("(max-width: 1023px), (prefers-reduced-motion: reduce)");
    const syncCollection = () => {
      if (!visible || manual.matches) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = section.getBoundingClientRect();
        const travel = Math.max(1, section.offsetHeight - window.innerHeight);
        const progress = Math.max(0, Math.min(1, -rect.top / travel));
        const index = Math.min(data.collections.length - 1, Math.round(progress * (data.collections.length - 1)));
        if (index !== activeCollectionRef.current) {
          activeCollectionRef.current = index;
          setActiveCollectionIndex(index);
        }
      });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) syncCollection();
    }, { rootMargin: "100px" });
    observer.observe(section);
    manual.addEventListener("change", syncCollection);
    window.addEventListener("scroll", syncCollection, { passive: true });
    window.addEventListener("resize", syncCollection);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      manual.removeEventListener("change", syncCollection);
      window.removeEventListener("scroll", syncCollection);
      window.removeEventListener("resize", syncCollection);
    };
  }, [data.collections.length]);

  useEffect(() => {
    const closeMenus = (event: PointerEvent) => {
      if (!controlsRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", closeMenus);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenus);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => () => { if (searchTimer.current) clearTimeout(searchTimer.current); }, []);

  const visibleProducts = data.products;

  useEffect(() => {
    const root = rootRef.current;
    const cards = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-product-card]") ?? []);
    if (!root || !cards.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("has-product-card-motion");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        (entry.target as HTMLElement).classList.add("is-card-visible");
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px 80px", threshold: 0.01 });
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [visibleProducts]);
  const selectedCollection = data.collections.find((collection) => collection.id === state.collectionId);
  const activeCount = countProductFilters(state.filters, state.collectionId) + (state.query ? 1 : 0);

  const patchState = (patch: Partial<ProductDiscoveryState>, mode?: "push" | "replace") => commit({ ...stateRef.current, ...patch }, mode);
  const toggle = (key: ProductFilterKey, value: string) => patchState({ filters: toggleProductFilter(state.filters, key, value) });
  const clearFilter = (key: ProductFilterKey) => patchState({ filters: { ...state.filters, [key]: [] } });
  const clearAll = () => { setQueryInput(""); commit(defaultState()); };

  const pageHref = (page: number) => {
    const params = new URLSearchParams(serializeProductDiscoveryState(data.state, data.filterGroups, data.collections));
    if (page > 1) params.set("page", String(page));
    return `${pathname}${params.size ? `?${params}` : ""}#product-library`;
  };
  return <div className="products-discovery is-ready" ref={rootRef}>
    <noscript><style>{".product-image img{opacity:1!important}"}</style></noscript>
    <section id="product-library" className="products-library" aria-labelledby="products-library-title">
      <header className="products-library__header">
        <p className="eyebrow">{isExport ? "Export catalogue" : data.source === "database" ? "Published catalogue" : "Current source library"}</p>
        <LibraryTitle id="products-library-title">Explore the surfaces.</LibraryTitle>
        <p>{isExport ? "Discover surfaces for your next project. Search the material library below." : "Search the current material image library, or combine the verified filters below."}</p>
      </header>

      <div className="products-controls" aria-label="Product controls" ref={controlsRef}>
        <label className="products-search"><span className="sr-only">Search products</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input value={queryInput} type="search" placeholder="Search materials" onChange={(event) => {
          const value = event.target.value.slice(0, 80); setQueryInput(value);
          stateRef.current = { ...stateRef.current, query: value.trim() };
          if (searchTimer.current) clearTimeout(searchTimer.current);
          searchTimer.current = setTimeout(() => patchState({ query: value.trim() }, "replace"), 250);
        }} /></label>
        {!isExport && data.filterGroups.map((group) => {
          const selected = state.filters[group.key];
          const summary = selected.length === 0 ? "All" : selected.length === 1 ? selected[0] : `${selected.length} selected`;
          const menuId = `products-${group.key}-menu`;
          return <div className={`products-control-menu${openMenu === group.key ? " is-open" : ""}`} key={group.key}>
            <button type="button" className="products-control-menu__trigger" aria-expanded={openMenu === group.key} aria-controls={menuId} onClick={() => setOpenMenu(openMenu === group.key ? null : group.key)}>
              <span>{group.label}</span><strong>{summary}</strong><i aria-hidden="true" />
            </button>
            <div className="products-control-menu__panel" id={menuId} role="listbox" aria-label={`Choose ${group.label.toLocaleLowerCase()}`} aria-multiselectable="true">
              <button type="button" role="option" aria-selected={selected.length === 0} onClick={() => { clearFilter(group.key); setOpenMenu(null); }}><span>All {group.label.toLocaleLowerCase()}</span><i aria-hidden="true" /></button>
              {group.options.map((option) => <button type="button" role="option" key={option.value} aria-selected={selected.includes(option.value)} onClick={() => toggle(group.key, option.value)}><span>{option.label}</span><i aria-hidden="true" /></button>)}
            </div>
          </div>;
        })}
        {!isExport && <div className={`products-control-menu${openMenu === "collection" ? " is-open" : ""}`}>
          <button type="button" className="products-control-menu__trigger" aria-expanded={openMenu === "collection"} aria-controls="products-collection-menu" onClick={() => setOpenMenu(openMenu === "collection" ? null : "collection")}>
            <span>Collection</span><strong>{selectedCollection?.name ?? "All"}</strong><i aria-hidden="true" />
          </button>
          <div className="products-control-menu__panel" id="products-collection-menu" role="listbox" aria-label="Choose collection">
            <button type="button" role="option" aria-selected={!state.collectionId} onClick={() => { patchState({ collectionId: null }); setOpenMenu(null); }}><span>All collections</span><i aria-hidden="true" /></button>
            {data.collections.map((collection) => <button type="button" role="option" key={collection.id} aria-selected={state.collectionId === collection.id} onClick={() => { patchState({ collectionId: collection.id }); setOpenMenu(null); }}><span>{collection.name}</span><i aria-hidden="true" /></button>)}
          </div>
        </div>}
      </div>

      {activeCount ? <div className="products-chips" aria-label={isExport ? "Active search" : "Active filters"}>
        {state.query ? <button type="button" onClick={() => { setQueryInput(""); patchState({ query: "" }); }}>Search: {state.query}<span aria-hidden="true">×</span></button> : null}
        {selectedCollection ? <button type="button" onClick={() => patchState({ collectionId: null })}>{selectedCollection.name}<span aria-hidden="true">×</span></button> : null}
        {data.filterGroups.flatMap((group) => state.filters[group.key].map((value) => <button type="button" key={`${group.key}-${value}`} onClick={() => toggle(group.key, value)}>{group.label}: {value}<span aria-hidden="true">×</span></button>))}
        <button type="button" className="products-clear" onClick={clearAll}>Clear all</button>
      </div> : null}

      <div className="products-result-line"><p aria-live="polite" aria-atomic="true">{pending ? "Updating materials…" : <><strong>{data.total}</strong> {data.total === 1 ? "material" : "materials"}{data.total > 0 && ` · ${(data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.total)}`}</>}</p>{!isExport && <label>Sort <select value={state.sort} onChange={event => patchState({ sort: event.target.value === "name" ? "name" : "featured" })}><option value="featured">Featured</option><option value="name">Name</option></select></label>}</div>
      {data.unavailable ? <div className="products-empty"><h3>The material library is temporarily unavailable.</h3><button type="button" onClick={() => router.refresh()}>Try again</button></div> : visibleProducts.length ? <div className="products-grid" ref={gridRef} aria-busy={pending}>
        {visibleProducts.map((product, index) => { const isPlank = Boolean(product.primaryMedia.width && product.primaryMedia.height && product.primaryMedia.width / product.primaryMedia.height >= 3); return <article className={`product-card${isPlank ? " product-card--plank" : ""}`} data-product-card data-product-transition-id={product.slug} key={product.id} style={{ "--product-index": index, "--product-order": index % 4 } as React.CSSProperties}>
          <Link className="product-card__link" href={`/products/${product.slug}`} prefetch={false} aria-label={`Explore ${product.name}`}>
            <div className="product-card__media">
              <ProgressiveProductImage key={product.primaryMedia.src} media={product.primaryMedia} priority={index < 2} />
              <span className="product-card__number" aria-hidden="true">{String((data.page - 1) * data.pageSize + index + 1).padStart(2, "0")}</span>
            </div>
            <div className="product-card__copy"><p className="eyebrow">{data.collections.find((collection) => collection.id === product.collectionId)?.name ?? product.category}</p><h3>{product.name}</h3>
              {[...product.sizes, ...product.colors, ...product.looks].length ? <p>{[...product.sizes, ...product.colors, ...product.looks].join(" / ")}</p> : <p>Material image study</p>}
            </div>
          </Link>
        </article>; })}
      </div> : <div className="products-empty"><span aria-hidden="true">0</span><h3>No material matches this view.</h3><p>{isExport ? "Try another material name, or clear the search to return to the full library." : "Remove one or more filters, or clear the search to return to the full library."}</p><button type="button" onClick={clearAll}>{isExport ? "Clear search" : "Clear all filters"}</button></div>}
      {data.totalPages > 1 && <nav className="products-pagination" aria-label="Product pages">
        {data.page > 1 ? <Link prefetch={false} href={pageHref(data.page - 1)} rel="prev">Previous</Link> : <span aria-disabled="true">Previous</span>}
        {productPageLinks(data.page, data.totalPages).map((page, index) => page === "gap" ? <span className="products-pagination__gap" key={`gap-${index}`}>…</span> : <Link prefetch={false} key={page} href={pageHref(page)} aria-label={`Page ${page}`} aria-current={page === data.page ? "page" : undefined}>{page}</Link>)}
        {data.page < data.totalPages ? <Link prefetch={false} href={pageHref(data.page + 1)} rel="next">Next</Link> : <span aria-disabled="true">Next</span>}
      </nav>}
    </section>

    {!isExport && data.collections.length > 0 ? <section className="products-collections" aria-labelledby="products-collections-title" style={{ "--collection-count": data.collections.length } as React.CSSProperties}>
      <div className="products-collections__sticky">
        <header><p className="eyebrow">Source groups</p><h2 id="products-collections-title">Browse<br />collections.</h2><p>Move through the material studies. Select one to return to its products.</p></header>
        <div className="products-collections__stage" aria-live="polite">
          {data.collections.map((collection, index) => <div className={`products-collection-scene${activeCollectionIndex === index ? " is-active" : ""}${collection.id === "200x1200" ? " products-collection-scene--plank" : ""}`} key={collection.id} aria-hidden={activeCollectionIndex !== index}>
            <span className="products-collection-scene__media">{collection.media.src && Math.abs(activeCollectionIndex - index) <= 1 ? <Image alt={collection.media.alt} fill loading="lazy" quality={75} sizes="(max-width: 1023px) 90vw, 58vw" src={collection.media.src} unoptimized={!collection.media.src.startsWith("/")} /> : null}</span>
            <span className="products-collection-scene__index">{String(index + 1).padStart(2, "0")}</span>
            <span className="products-collection-scene__name">{collection.name}</span>
          </div>)}
        </div>
        <nav className="products-collections__nav" aria-label="Collection sequence">
          {data.collections.map((collection, index) => <button type="button" key={collection.id} className={activeCollectionIndex === index ? "is-active" : ""} aria-current={activeCollectionIndex === index ? "step" : undefined} onClick={() => {
            if (window.matchMedia("(max-width: 1023px), (prefers-reduced-motion: reduce)").matches) { setActiveCollectionIndex(index); activeCollectionRef.current = index; return; }
            const section = document.querySelector<HTMLElement>(".products-collections");
            if (!section) return;
            const distance = section.scrollHeight - window.innerHeight;
            window.scrollTo({ top: section.offsetTop + distance * (index / Math.max(1, data.collections.length - 1)), behavior: "smooth" });
          }}><span>{String(index + 1).padStart(2, "0")}</span><strong>{collection.name}</strong></button>)}
        </nav>
        <button className="products-collections__select" type="button" onClick={() => { const collection = data.collections[activeCollectionIndex]; if (!collection) return; patchState({ collectionId: collection.id }); document.querySelector(".products-library")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); }}>View this collection <Arrow /></button>
      </div>
    </section> : null}

    {!isExport && <section className="products-next" data-header-theme="dark"><p className="eyebrow">Material conversations</p><h2>A surface becomes meaningful in context.</h2><p>Explore how ICON surfaces come to life across different spaces.</p><Link href="/applications" prefetch={false}>Explore applications<span className="circle"><Arrow diagonal /></span></Link></section>}

  </div>;
}
