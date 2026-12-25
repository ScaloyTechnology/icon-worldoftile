import styles from "./image-loading-indicator.module.css";

export function ImageLoadingIndicator({ tone = "light", failed = false }: Readonly<{
  tone?: "light" | "dark";
  failed?: boolean;
}>) {
  return <span className={styles.indicator} data-tone={tone} role="status" aria-live="polite">
    {!failed && <span className={styles.spinner} aria-hidden="true" />}
    <span className={styles.label}>{failed ? "Image unavailable" : "Loading image…"}</span>
  </span>;
}
