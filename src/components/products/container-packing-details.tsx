import Image from "next/image";
import documents from "@/content/container-packing-documents.json";
import { Arrow } from "@/components/arrow";
import styles from "./container-packing-details.module.css";

function fileSize(bytes: number) {
  return bytes < 1_000_000
    ? `${Math.ceil(bytes / 1000)} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function ContainerPackingDetails() {
  return (
    <section className={styles.section} id="container-packing" aria-labelledby="container-packing-title">
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Export resources</p>
          <h2 id="container-packing-title">Container Packing Detail</h2>
        </div>
        <p>Find packing information by tile format. Open a PDF in a new tab or download a copy.</p>
      </header>
      <ul className={styles.documents}>
        {documents.map((document) => (
          <li className={styles.document} key={document.href}>
            <a className={styles.preview} href={document.href} type="application/pdf" target="_blank" rel="noopener noreferrer" aria-label={`Preview ${document.title}: open PDF in a new tab`}>
              <Image
                src={document.previewSrc}
                alt={`First page of ${document.title}`}
                width={document.previewWidth}
                height={document.previewHeight}
                loading="lazy"
                unoptimized
              />
            </a>
            <div className={styles.documentHeading}>
              <div>
                <h3>{document.title}</h3>
                <p>PDF <span aria-hidden="true">·</span> {fileSize(document.bytes)}</p>
              </div>
            </div>
            <div className={styles.actions}>
              <a href={document.href} type="application/pdf" target="_blank" rel="noopener noreferrer" aria-label={`Open ${document.title} PDF in a new tab`}>
                Open PDF <Arrow diagonal />
              </a>
              <a href={document.href} type="application/pdf" download={document.downloadName} aria-label={`Download ${document.title} PDF`}>
                Download
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                  <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
                </svg>
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
