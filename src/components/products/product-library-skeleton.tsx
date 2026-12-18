export function ProductLibrarySkeleton() {
  return <section className="products-library products-library--pending" data-route-pending aria-busy="true" aria-label="Loading products">
    <p role="status">Loading materials…</p>
    <div className="products-grid" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <div className="product-card-skeleton" key={index}><span /><i /></div>)}
    </div>
  </section>;
}
