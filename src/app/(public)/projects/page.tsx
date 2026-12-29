import { pageMetadata } from "@/lib/seo";
import styles from "./projects-coming-soon.module.css";

const description = "ICON projects are coming soon.";

export const metadata = pageMetadata("Projects | Coming Soon", description, "/projects");

export default function ProjectsPage() {
  return (
    <main id="main" className={styles.page} aria-labelledby="projects-title">
      <h1 id="projects-title" className={styles.title}>Coming Soon</h1>
    </main>
  );
}
