"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { adminRequestError, readAdminApiResponse } from "@/lib/admin-api-client";
import { formatUploadMegabytes, MAX_PRODUCT_IMAGE_BYTES } from "@/lib/admin-upload-limits";
import { saveProduct } from "@/server/admin/product-actions";
import type { ProductEditorData, ProductEditorMedia, ProductEditorOption, ProductEditorVariant } from "@/server/admin/product-editor-data";
import type { ProductMarket } from "@/types/products";
import { ProductThicknessPicker } from "./product-thickness-picker";
import styles from "./product-editor.module.css";

type VariantState = ProductEditorVariant & { clientKey: string };

function selectThicknesses(current: VariantState[], sizeId: string, values: readonly string[], original: readonly ProductEditorVariant[]): VariantState[] {
  const group = current.filter(variant => variant.sizeId === sizeId);
  const thicknesses = values.length ? [...new Set(values.map(value => String(Number(value))))] : [""];
  const usedIds = new Set<string>();
  const replacements = thicknesses.map(thicknessMm => {
    const existing = group.find(variant => variant.thicknessMm === thicknessMm)
      ?? original.find(variant => variant.sizeId === sizeId && variant.thicknessMm === thicknessMm && !current.some(item => item.id && item.id === variant.id))
      ?? group.find(variant => (variant.thicknessMm === "" || thicknessMm === "") && (!variant.id || !usedIds.has(variant.id)));
    if (existing?.id) usedIds.add(existing.id);
    return { clientKey: existing?.id ?? `${sizeId}:${thicknessMm || "unspecified"}`, id: existing?.id ?? null, sizeId, sku: existing?.sku ?? "", thicknessMm };
  });
  const index = current.findIndex(variant => variant.sizeId === sizeId);
  const next = current.filter(variant => variant.sizeId !== sizeId);
  next.splice(index < 0 ? next.length : index, 0, ...replacements);
  return next;
}

type ProductEditorProps = Readonly<{
  data: ProductEditorData;
  error?: string;
  saved?: boolean;
  returnHref?: string;
  onCancel?: () => void;
  onDirty?: () => void;
  onPendingChange?: (pending: boolean) => void;
}>;

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function PendingBridge({ onChange }: Readonly<{ onChange?: (pending: boolean) => void }>) {
  const { pending } = useFormStatus();
  useEffect(() => onChange?.(pending), [onChange, pending]);
  return null;
}

function SubmitControls({ published, onCancel }: Readonly<{ published: boolean; onCancel?: () => void }>) {
  const { pending } = useFormStatus();
  return <>
    <button className={styles.tertiary} disabled={pending} name="intent" type="submit" value="draft">Save draft</button>
    <button className={styles.primary} disabled={pending} name="intent" type="submit" value={published ? "save" : "publish"}>{pending ? "Saving…" : published ? "Save changes" : "Publish product"}</button>
    <button className={styles.cancel} disabled={pending} onClick={onCancel} type="button">Cancel</button>
  </>;
}

function responseAsset(value: unknown): ProductEditorMedia | null {
  if (typeof value !== "object" || value === null || !("asset" in value)) return null;
  const asset = value.asset;
  if (typeof asset !== "object" || asset === null || !("id" in asset) || !("label" in asset) || !("src" in asset) || !("mimeType" in asset)) return null;
  return typeof asset.id === "string" && typeof asset.label === "string" && (typeof asset.src === "string" || asset.src === null) && typeof asset.mimeType === "string"
    ? { id: asset.id, label: asset.label, src: asset.src, mimeType: asset.mimeType,
        originalFilename: "originalFilename" in asset && typeof asset.originalFilename === "string" ? asset.originalFilename : undefined,
        byteSize: "byteSize" in asset && typeof asset.byteSize === "number" ? asset.byteSize : undefined,
        width: "width" in asset && typeof asset.width === "number" ? asset.width : null,
        height: "height" in asset && typeof asset.height === "number" ? asset.height : null }
    : null;
}

function responseError(value: unknown) {
  return typeof value === "object" && value !== null && "error" in value && typeof value.error === "string"
    ? value.error
    : "The file could not be uploaded.";
}

function responseOption(value: unknown, key: "size" | "option"): ProductEditorOption | null {
  if (typeof value !== "object" || value === null) return null;
  const option = key === "size" ? ("size" in value ? value.size : null) : ("option" in value ? value.option : null);
  if (typeof option !== "object" || option === null || !("id" in option) || !("label" in option)) return null;
  return typeof option.id === "string" && typeof option.label === "string" ? { id: option.id, label: option.label } : null;
}

function responseMessage(value: unknown) {
  return typeof value === "object" && value !== null && "error" in value && typeof value.error === "string"
    ? value.error
    : "The Size could not be created. Please try again.";
}

type LocalUpload = Readonly<{
  id: string;
  name: string;
  byteSize: number;
  preview: string;
  status: "uploading" | "complete" | "error";
  message: string;
}>;

function LocalMediaUpload({ onUploaded, allowPdf = false, multiple = false, altPlaceholder }: Readonly<{ onUploaded: (asset: ProductEditorMedia) => void; allowPdf?: boolean; multiple?: boolean; altPlaceholder?: string }>) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextUploadId = useRef(0);
  const controllers = useRef(new Map<string, AbortController>());
  const previews = useRef(new Set<string>());
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [alt, setAlt] = useState("");
  const uploading = uploads.some((item) => item.status === "uploading");

  useEffect(() => () => {
    controllers.current.forEach((controller) => controller.abort());
    previews.current.forEach((preview) => URL.revokeObjectURL(preview));
  }, []);

  const updateUpload = (id: string, patch: Partial<LocalUpload>) => {
    setUploads((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const clearUpload = (id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setUploads((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed?.preview) {
        URL.revokeObjectURL(removed.preview);
        previews.current.delete(removed.preview);
      }
      return current.filter((item) => item.id !== id);
    });
  };

  const upload = async (file: File, id: string): Promise<ProductEditorMedia | null> => {
    const controller = new AbortController();
    controllers.current.set(id, controller);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("alt", alt.trim() || file.name.replace(/\.[^.]+$/, ""));
      const response = await fetch("/api/admin/product-media", { method: "POST", body, signal: controller.signal });
      const payload = await readAdminApiResponse(response, `Could not upload ${file.name}.`);
      const asset = responseAsset(payload);
      if (!asset) {
        updateUpload(id, { status: "error", message: responseError(payload) });
        return null;
      }
      const dimensions = asset.width && asset.height ? `${asset.width} × ${asset.height} px` : "";
      const resolutionAdvice = asset.width && asset.height && Math.max(asset.width, asset.height) < 1600
        ? ". Use a larger original for sharper full-screen viewing." : "";
      updateUpload(id, { status: "complete", message: `Uploaded and selected${dimensions ? ` — ${dimensions}` : ""}${resolutionAdvice}` });
      return asset;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return null;
      updateUpload(id, { status: "error", message: adminRequestError(cause, `Could not upload ${file.name}.`) });
      return null;
    } finally {
      controllers.current.delete(id);
    }
  };

  const chooseFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files, (file) => {
      const id = `${Date.now()}-${nextUploadId.current++}`;
      const oversized = file.type !== "application/pdf" && file.size > MAX_PRODUCT_IMAGE_BYTES;
      const preview = !oversized && file.type.startsWith("image/") ? URL.createObjectURL(file) : "";
      if (preview) previews.current.add(preview);
      const item: LocalUpload = { id, name: file.name, byteSize: file.size, preview,
        status: oversized ? "error" : "uploading", message: oversized ? "Image exceeds the 2 MB limit. Choose a smaller image." : "Uploading securely…" };
      return { file, item };
    });
    if (!multiple) uploads.forEach((item) => clearUpload(item.id));
    setUploads((current) => multiple ? [...current, ...selected.map(({ item }) => item)] : selected.map(({ item }) => item));
    void Promise.all(selected.filter(({ item }) => item.status === "uploading").map(({ file, item }) => upload(file, item.id))).then((assets) => {
      assets.forEach((asset) => { if (asset) onUploaded(asset); });
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return <div className={styles.upload}>
    <label className={styles.altField}>Alternative text
      <input maxLength={300} value={alt} onChange={(event) => setAlt(event.target.value)} placeholder={altPlaceholder ?? (allowPdf ? "Name this technical file" : "Describe the surface or room")} />
    </label>
    <div className={styles.uploadControl}>
      <label className={styles.filePicker} htmlFor={fileInputId} aria-disabled={uploading}>
        <input
          accept={allowPdf ? "image/jpeg,image/png,image/webp,image/avif,application/pdf" : "image/jpeg,image/png,image/webp,image/avif"}
          disabled={uploading}
          id={fileInputId}
          multiple={multiple}
          onChange={(event) => chooseFiles(event.target.files)}
          ref={fileInputRef}
          type="file"
        />
        <span>{uploading ? "Uploading…" : multiple ? "Choose images from computer" : "Choose from computer"}</span>
      </label>
      {uploads.length ? <div className={styles.localSelections} aria-live="polite">
        {uploads.map((item) => <div className={styles.localSelection} data-status={item.status} key={item.id}>
          {item.preview ? <img alt="" src={item.preview} /> : <span className={styles.pdfPreview}>FILE</span>}
          <span><strong title={item.name}>{item.name}</strong><small>{formatUploadMegabytes(item.byteSize)}</small><small>{item.message}</small>{item.status === "uploading" ? <progress aria-label={`Uploading ${item.name}`} /> : null}</span>
          <button aria-label={`${item.status === "uploading" ? "Cancel" : "Dismiss"} ${item.name}`} onClick={() => clearUpload(item.id)} type="button">×</button>
        </div>)}
      </div> : null}
    </div>
    <small>{allowPdf ? "JPG, PNG, WebP, AVIF or PDF." : "JPG, PNG, WebP or AVIF."} Maximum 2 MB per new image.{allowPdf ? " PDFs: maximum 100 MB." : ""} {multiple ? "Select multiple images in one batch. " : ""}Upload starts immediately after selection. Existing images are kept. Portrait, square and landscape images keep their original proportions.</small>
  </div>;
}

type MediaBrowserProps = Readonly<{
  assets: readonly ProductEditorMedia[];
  selected: readonly string[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onUpload: (asset: ProductEditorMedia) => void;
  multiple?: boolean;
  allowPdf?: boolean;
  altPlaceholder?: string;
}>;

export function AdminMediaPicker({ assets, selected, onSelect, onRemove, onUpload, multiple = false, allowPdf = false, altPlaceholder }: MediaBrowserProps) {
  const selectedAssets = selected
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset): asset is ProductEditorMedia => Boolean(asset));
  return <div className={styles.mediaBrowser}>
    {selectedAssets.length ? <div className={styles.selectedMedia} aria-label="Selected media">
      {selectedAssets.map((asset, index) => <figure key={asset.id}>
        <span>{asset.src && asset.mimeType.startsWith("image/") ? <Image alt="" fill sizes="110px" src={asset.src} unoptimized={!asset.src.startsWith("/")} /> : <i>PDF</i>}</span>
        <figcaption><span className={styles.mediaFilename} title={asset.originalFilename ?? asset.label}>{asset.originalFilename ?? asset.label}</span>{typeof asset.byteSize === "number" ? <small>{formatUploadMegabytes(asset.byteSize)}</small> : null}<small>{multiple ? String(index + 1).padStart(2, "0") : "Selected"}</small></figcaption>
        <button aria-label={`Remove ${asset.label}`} onClick={() => onRemove(asset.id)} type="button">×</button>
      </figure>)}
    </div> : null}
    <LocalMediaUpload allowPdf={allowPdf} altPlaceholder={altPlaceholder} multiple={multiple} onUploaded={(asset) => { onUpload(asset); onSelect(asset.id); }} />
  </div>;
}

type ProductSizeFieldProps = Readonly<{
  options: readonly ProductEditorOption[];
  variants: readonly ProductEditorVariant[];
  onToggle: (id: string, checked: boolean) => void;
  onThicknessChange: (sizeId: string, thicknesses: string[]) => void;
  thicknessOptions: readonly string[];
  onCreated: (size: ProductEditorOption, thicknessMm: string) => void;
  onRefresh: () => void;
  libraryError: string;
}>;

function ProductSizeField({ options, variants, onToggle, onThicknessChange, thicknessOptions, onCreated, onRefresh, libraryError }: ProductSizeFieldProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [label, setLabel] = useState("");
  const [widthMm, setWidthMm] = useState("");
  const [lengthMm, setLengthMm] = useState("");
  const [thicknessMm, setThicknessMm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const selected = [...new Set(variants.map(variant => variant.sizeId))];
  const selectedLabels = options.filter((option) => selected.includes(option.id)).map((option) => option.label);

  const closeDialog = () => {
    if (pending) return;
    dialogRef.current?.close();
    setOpen(false);
    setError("");
    addButtonRef.current?.focus();
  };

  const createSize = async () => {
    if (pending) return;
    const inputs = dialogRef.current?.querySelectorAll<HTMLInputElement>("input");
    if (inputs && Array.from(inputs).some(input => !input.reportValidity())) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/sizes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, widthMm, lengthMm }),
      });
      const payload = await readAdminApiResponse(response, "The Size could not be created.");
      const size = responseOption(payload, "size");
      if (!size) {
        setError(responseMessage(payload));
        return;
      }
      onCreated(size, thicknessMm.trim());
      setLabel("");
      setWidthMm("");
      setLengthMm("");
      setThicknessMm("");
      dialogRef.current?.close();
      setOpen(false);
      addButtonRef.current?.focus();
    } catch (cause) {
      setError(adminRequestError(cause, "The Size could not be created."));
    } finally {
      setPending(false);
    }
  };

  return <div className={styles.sizeField}>
    <div className={styles.sizeFieldHeader}>
      <span>Size & thickness</span>
      <button
        aria-label="Add a new Size"
        className={styles.sizeAdd}
        onClick={() => { setError(""); setOpen(true); dialogRef.current?.showModal(); }}
        ref={addButtonRef}
        title="Add a new Size"
        type="button"
      >+</button>
    </div>
    <details className={styles.sizeDropdown}>
      <summary><span>{selectedLabels.length ? selectedLabels.join(", ") : "Choose size"}</span><small>{selected.length ? `${selected.length} selected` : "None selected"}</small></summary>
      <div className={styles.sizeOptions}>
        {options.length ? options.map((option) => <label key={option.id}>
          <input checked={selected.includes(option.id)} onChange={(event) => onToggle(option.id, event.target.checked)} type="checkbox" />
          <span>{option.label}</span>
        </label>) : <p>No Sizes have been added yet. Use the plus button to create one.</p>}
      </div>
    </details>
    <small>Choose one or more sizes from the shared Size library. Existing product selections are kept.</small>
    <div className={styles.sizeLibraryActions}>
      <a href="/admin/sizes" target="_blank" rel="noopener noreferrer">Manage sizes ↗</a>
      <button onClick={onRefresh} type="button">Refresh sizes</button>
    </div>
    {libraryError ? <small role="alert">{libraryError}</small> : null}
    {selected.map(sizeId => <ProductThicknessPicker key={sizeId}
      label={options.find(option => option.id === sizeId)?.label ?? "Selected size"}
      options={[...thicknessOptions, ...variants.map(variant => variant.thicknessMm).filter(Boolean)]}
      selected={variants.filter(variant => variant.sizeId === sizeId).map(variant => variant.thicknessMm).filter(Boolean)}
      onChange={values => onThicknessChange(sizeId, values)} />)}

    <dialog
      aria-labelledby="add-size-title"
      className={styles.sizeDialog}
      onCancel={(event) => { event.preventDefault(); closeDialog(); }}
      onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); void createSize(); } }}
      ref={dialogRef}
    >
      <div className={styles.sizeDialogHeader}>
        <div><span>Size library</span><h3 id="add-size-title">Add a new Size</h3></div>
        <button aria-label="Close Size popup" disabled={pending} onClick={closeDialog} type="button">×</button>
      </div>
      <div className={styles.sizeDialogFields}>
        <label>Size label *<input autoFocus disabled={!open || pending} maxLength={100} onChange={(event) => setLabel(event.target.value)} placeholder="600 × 1200 mm" required value={label} /></label>
        <label>Width (mm) *<input disabled={!open || pending} min="0.01" onChange={(event) => setWidthMm(event.target.value)} required step="0.01" type="number" value={widthMm} /></label>
        <label>Length (mm) *<input disabled={!open || pending} min="0.01" onChange={(event) => setLengthMm(event.target.value)} required step="0.01" type="number" value={lengthMm} /></label>
        <label>Thickness for this product (mm)<input disabled={!open || pending} min="0.01" step="any" inputMode="decimal" type="number" placeholder="e.g. 9" value={thicknessMm} onChange={event => setThicknessMm(event.target.value)} /></label>
      </div>
      {error ? <p className={styles.sizeDialogError} role="alert">{error}</p> : null}
      <div className={styles.sizeDialogActions}>
        <button disabled={pending} onClick={closeDialog} type="button">Cancel</button>
        <button disabled={pending || !label.trim() || !widthMm || !lengthMm} onClick={() => void createSize()} type="button">{pending ? "Adding…" : "Add size"}</button>
      </div>
    </dialog>
  </div>;
}

function ProductFilterField({ definition, selected, onDirty }: Readonly<{
  definition: ProductEditorData["attributes"][number];
  selected: readonly string[];
  onDirty: () => void;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [options, setOptions] = useState([...definition.values]);
  const [selectedIds, setSelectedIds] = useState(() => new Set(selected.filter((id) => definition.values.some((option) => option.id === id))));
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const selectedLabels = options.filter((option) => selectedIds.has(option.id)).map((option) => option.label);
  const closeDialog = () => {
    if (pending) return;
    dialogRef.current?.close();
    setOpen(false);
    setError("");
    addButtonRef.current?.focus();
  };
  const createOption = async () => {
    if (pending || !dialogRef.current?.querySelector<HTMLInputElement>("input")?.reportValidity()) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/product-filter-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ definitionId: definition.id, label }),
      });
      const payload = await readAdminApiResponse(response, "The option could not be added.");
      const option = responseOption(payload, "option");
      if (!option) throw new Error("The option could not be added. Please try again.");
      setOptions(current => current.some(item => item.id === option.id) ? current : [...current, option]);
      setSelectedIds(current => new Set([...current, option.id]));
      onDirty();
      setLabel("");
      dialogRef.current?.close();
      setOpen(false);
      addButtonRef.current?.focus();
    } catch (cause) {
      setError(adminRequestError(cause, "The option could not be added."));
    } finally {
      setPending(false);
    }
  };

  return <div className={styles.filterField}>
    <div className={styles.sizeFieldHeader}>
      <span>{definition.name}</span>
      <button ref={addButtonRef} type="button" className={styles.sizeAdd}
        aria-label={`Add a new ${definition.name} option`} title={`Add a new ${definition.name} option`}
        onClick={() => { setError(""); setOpen(true); dialogRef.current?.showModal(); }}>+</button>
    </div>
    <details className={styles.sizeDropdown}>
      <summary>
        <span>{selectedLabels.length ? selectedLabels.join(", ") : `Choose ${definition.name.toLowerCase()}`}</span>
        <small>{selectedLabels.length ? `${selectedLabels.length} selected` : "All"}</small>
      </summary>
      <div className={styles.sizeOptions}>
        {options.map((option) => <label key={option.id}>
          <input
            checked={selectedIds.has(option.id)}
            name="attributeValueId"
            onChange={(event) => setSelectedIds((current) => {
              const next = new Set(current);
              if (event.target.checked) next.add(option.id); else next.delete(option.id);
              return next;
            })}
            type="checkbox"
            value={option.id}
          />
          <span>{option.label}</span>
        </label>)}
      </div>
    </details>
    <small>Select one or more values used by the public Product filter.</small>
    <dialog ref={dialogRef} className={styles.sizeDialog} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); closeDialog(); }}
      onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); void createOption(); }
      }}>
      <div className={styles.sizeDialogHeader}>
        <div><span>{definition.name} library</span><h3 id={titleId}>Add a new {definition.name} option</h3></div>
        <button type="button" aria-label="Close option popup" disabled={pending} onClick={closeDialog}>×</button>
      </div>
      <div className={styles.sizeDialogFields}>
        <label>Option name *<input autoFocus disabled={!open || pending} required maxLength={100}
          value={label} onChange={event => setLabel(event.target.value)} /></label>
      </div>
      {error && <p className={styles.sizeDialogError} role="alert">{error}</p>}
      <div className={styles.sizeDialogActions}>
        <button type="button" disabled={pending} onClick={closeDialog}>Cancel</button>
        <button type="button" disabled={pending || !label.trim()} onClick={() => void createOption()}>{pending ? "Adding…" : "Add option"}</button>
      </div>
    </dialog>
  </div>;
}

export function ProductEditor({ data, error, saved, returnHref = "/admin/products", onCancel, onDirty, onPendingChange }: ProductEditorProps) {
  const product = data.product;
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(product));
  const [mainImage, setMainImage] = useState(product?.previewMediaId ?? "");
  const [images, setImages] = useState<ProductEditorMedia[]>([...data.images]);
  const [gallery, setGallery] = useState<string[]>([...(product?.galleryIds ?? [])]);
  const [variants, setVariants] = useState<VariantState[]>(() => (product?.variants ?? []).map((item, index) => ({ ...item, clientKey: item.id ?? `existing-${index}` })));
  const [sizes, setSizes] = useState<ProductEditorOption[]>([...data.sizes]);
  const [sizeLibraryError, setSizeLibraryError] = useState("");
  const [sizeRefresh, setSizeRefresh] = useState(0);
  // Refresh only the choices, never the unsaved product or its variant assignments.
  useEffect(() => {
    let controller: AbortController | undefined;
    const refresh = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/admin/sizes", { cache: "no-store", signal: request.signal });
        const payload = await readAdminApiResponse(response, "The Size library could not be refreshed.");
        if (typeof payload !== "object" || payload === null || !("sizes" in payload) || !Array.isArray(payload.sizes)) throw new Error("The Size library returned an invalid response.");
        const options = payload.sizes.map(item => responseOption({ size: item }, "size"));
        if (options.some(option => option === null)) throw new Error("The Size library returned an invalid response.");
        if (!request.signal.aborted) {
          setSizes(options.filter((option): option is ProductEditorOption => option !== null));
          setSizeLibraryError("");
        }
      } catch (cause) {
        if (!request.signal.aborted) setSizeLibraryError(adminRequestError(cause, "The Size library could not be refreshed. Your product selections were kept."));
      }
    };
    const onFocus = () => { void refresh(); };
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
    void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sizeRefresh]);
  const [markets, setMarkets] = useState<readonly ProductMarket[]>(product?.markets ?? ["DOMESTIC"]);
  const editableAttributes = data.attributes;
  const editableAttributeIds = new Set(data.managedAttributeValueIds);
  const retainedAttributeIds = (product?.attributeValueIds ?? []).filter((id) => !editableAttributeIds.has(id));
  const addImage = (asset: ProductEditorMedia) => setImages((current) => current.some((item) => item.id === asset.id) ? current : [asset, ...current]);
  const selectGallery = (id: string) => setGallery((current) => current.includes(id) ? current : [...current, id]);
  const removeGallery = (id: string) => setGallery((current) => current.filter((item) => item !== id));
  const selectSize = (sizeId: string, checked: boolean) => {
    const existing = product?.variants.filter(variant => variant.sizeId === sizeId) ?? [];
    setVariants((current) => checked
      ? current.some((variant) => variant.sizeId === sizeId) ? current : [...current, ...(existing.length ? existing.map(variant => ({ ...variant, clientKey: variant.id ?? `${sizeId}:${variant.thicknessMm}` })) : [{ clientKey: `new-${sizeId}`, id: null, sizeId, sku: "", thicknessMm: "" }])]
      : current.filter((variant) => variant.sizeId !== sizeId));
  };
  const touch = () => onDirty?.();
  const addSize = (size: ProductEditorOption, thicknessMm: string) => {
    setSizes((current) => current.some((item) => item.id === size.id) ? current : [...current, size]);
    if (thicknessMm) setVariants(current => selectThicknesses(current, size.id,
      [...current.filter(variant => variant.sizeId === size.id).map(variant => variant.thicknessMm).filter(Boolean), thicknessMm], product?.variants ?? []));
    else selectSize(size.id, true);
    touch();
  };

  return <div className={styles.editor}>
    <header className={styles.header}>
      <div><p>Content studio / Products</p><h1 id="product-editor-title">{product ? `Edit ${product.name}` : "Add product"}</h1><span>A concise Product record for the public catalogue.</span></div>
      <button autoFocus aria-label="Close product editor" className={styles.close} onClick={onCancel} type="button">×</button>
    </header>
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    {saved ? <p className={styles.success} role="status">Product saved and public Product routes revalidated.</p> : null}
    <form action={saveProduct} className={styles.form} onChange={touch}>
      <input name="returnHref" type="hidden" value={returnHref} />
      <PendingBridge onChange={onPendingChange} />
      <input name="id" type="hidden" value={product?.id ?? ""} />
      <input name="previewMediaId" type="hidden" value={mainImage} />
      <input name="primaryTextureId" type="hidden" value={product?.primaryTextureId ?? ""} />
      <input name="gallery" type="hidden" value={JSON.stringify(gallery)} />
      <input name="variants" type="hidden" value={JSON.stringify(variants.map((variant) => ({ id: variant.id, sizeId: variant.sizeId, sku: variant.sku, thicknessMm: variant.thicknessMm })))} />
      <input name="seoTitle" type="hidden" value={product?.seoTitle ?? ""} />
      <input name="seoDescription" type="hidden" value={product?.seoDescription ?? ""} />
      <input name="seoImageId" type="hidden" value={product?.seoImageId ?? ""} />
      <input name="seoNoIndex" type="hidden" value={product?.seoNoIndex ? "on" : ""} />
      {retainedAttributeIds.map((id) => <input key={id} name="attributeValueId" type="hidden" value={id} />)}

      <div className={styles.formBody}>
        <section>
          <div className={styles.sectionTitle}><span>01</span><div><h2>Basic details</h2><p>Name, code and public slug.</p></div></div>
          <div className={styles.fields}>
            <label>Product name *<input name="name" required maxLength={160} value={name} onChange={(event) => { const next = event.target.value; setName(next); if (!slugTouched) setSlug(slugify(next)); }} /></label>
            <label>Product code<input name="code" maxLength={100} defaultValue={product?.code ?? ""} /></label>
            <label className={styles.slugField}>Public slug *<input name="slug" required maxLength={160} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => { setSlugTouched(true); setSlug(event.target.value.toLowerCase()); }} /><small>Generated for new Products; existing slugs stay unchanged unless edited.</small></label>
          </div>
        </section>

        <section>
          <div className={styles.sectionTitle}><span>02</span><div><h2>Classification</h2><p>Collections, sizes, thickness and the public catalogue filters.</p></div></div>
          <div className={styles.classification}>
            <fieldset className={styles.wide}>
              <legend>Display product in *</legend>
              <div className={styles.choiceGrid}>
                {(["DOMESTIC", "EXPORT"] as const).map(market => <label key={market}>
                  <input type="checkbox" name="market" value={market} checked={markets.includes(market)} required={markets.length === 0}
                    onChange={event => setMarkets(current => event.target.checked ? [...current, market] : current.filter(value => value !== market))} />
                  <span>{market === "DOMESTIC" ? "Domestic" : "Export"}<small>{market === "DOMESTIC" ? "Domestic" : "Export"} products page</small></span>
                </label>)}
              </div>
              <small>Select Domestic, Export, or both. You can change these selections later by editing the product.</small>
            </fieldset>
            <fieldset><legend>Collection</legend><div className={styles.choiceGrid}>{data.collections.map((item) => <label key={item.id}><input defaultChecked={product?.collectionIds.includes(item.id)} name="collectionId" type="checkbox" value={item.id} /><span>{item.label}<small>{item.state?.toLowerCase()}</small></span></label>)}</div><small>Multiple published Collections may be assigned. Existing archived links remain visible while editing.</small></fieldset>
            <ProductSizeField options={sizes} variants={variants} onToggle={(id, checked) => { selectSize(id, checked); touch(); }} onCreated={addSize}
              libraryError={sizeLibraryError} onRefresh={() => setSizeRefresh(value => value + 1)}
              thicknessOptions={data.thicknessOptions}
              onThicknessChange={(sizeId, thicknesses) => {
                setVariants(current => selectThicknesses(current, sizeId, thicknesses, product?.variants ?? []));
                touch();
              }} />
            {editableAttributes.map((definition) => <ProductFilterField definition={definition} key={`${product?.id ?? "new"}-${definition.id}`} selected={product?.attributeValueIds ?? []} onDirty={touch} />)}
          </div>
        </section>

        <section>
          <div className={styles.sectionTitle}><span>03</span><div><h2>Images</h2><p>Upload images from your computer.</p></div></div>
          <div className={styles.mediaSection}><h3>Main image</h3><p>Required before publishing and used by Product cards.</p><AdminMediaPicker assets={images} selected={mainImage ? [mainImage] : []} onSelect={(id) => { setMainImage(id); touch(); }} onRemove={() => { setMainImage(""); touch(); }} onUpload={addImage} /></div>
          <div className={styles.mediaSection}><h3>Gallery</h3><p>Selected images retain the displayed order. Use the remove button to unlink an image.</p><AdminMediaPicker assets={images} selected={gallery} onSelect={(id) => { selectGallery(id); touch(); }} onRemove={(id) => { removeGallery(id); touch(); }} onUpload={addImage} multiple /></div>
        </section>

        <section>
          <div className={styles.sectionTitle}><span>04</span><div><h2>Publishing</h2><p>Visibility, featured state and deterministic ordering.</p></div></div>
          <div className={styles.fields}>
            <label>Status<select name="state" defaultValue={product?.state ?? "DRAFT"}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select><small>Publishing requires an approved Main Image.</small></label>
            <label>Display order<input name="sortOrder" type="number" min={0} max={100000} defaultValue={product?.sortOrder ?? 0} /></label>
            <label className={styles.toggle}><input name="isFeatured" type="checkbox" defaultChecked={product?.isFeatured} /><span><strong>Featured</strong><small>Prioritised in public sorting.</small></span></label>
            <label className={styles.toggle}><input name="homepageHeroEligible" type="checkbox" defaultChecked={product?.homepageHeroEligible} /><span><strong>Homepage eligible</strong><small>May be selected for homepage Product imagery.</small></span></label>
          </div>
        </section>
      </div>

      <footer className={styles.actions}><SubmitControls published={product?.state === "PUBLISHED"} onCancel={onCancel} /></footer>
    </form>
  </div>;
}
