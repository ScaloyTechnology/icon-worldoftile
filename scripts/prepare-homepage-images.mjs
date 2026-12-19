// Optional asset preparation, independent of Next builds and the database.
// Keep original artwork intact; serve smaller responsive copies directly.
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, "src/content/homepage-image-variants.json"), "utf8"));
const destination = path.join(root, "public/assets/home/responsive");
await mkdir(destination, { recursive: true });
sharp.concurrency(2);
for (const source of manifest.sources) {
  const name = path.basename(source, ".webp");
  for (const width of manifest.widths) {
    await sharp(path.join(root, "public", source.slice(1)))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toFile(path.join(destination, `${name}-${width}.webp`));
  }
}
