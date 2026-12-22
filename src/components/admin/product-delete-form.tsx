"use client";

import { deleteProduct } from "@/server/admin/product-actions";

export function ProductDeleteForm({ id, name, returnHref = "/admin/products" }: Readonly<{ id: string; name: string; returnHref?: string }>) {
  return <form action={deleteProduct} onSubmit={event => {
    if (!window.confirm(`Permanently delete “${name}”? Its product data and variants will be removed. Enquiry records will be kept.`)) {
      event.preventDefault();
    }
  }}>
    <input name="id" type="hidden" value={id} />
    <input name="returnHref" type="hidden" value={returnHref} />
    <button type="submit">Delete permanently</button>
  </form>;
}
