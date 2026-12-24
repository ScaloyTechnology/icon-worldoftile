import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Copy the supplied photographs unchanged; Next Image handles delivery sizing.
const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "surface fetch images");
const destination = path.join(root, "public/assets/home/finishes");
await mkdir(destination, { recursive: true });
const files = (await readdir(source)).filter(file => /\.(jpe?g|png|avif|webp)$/i.test(file))
  .sort((a, b) => a.localeCompare(b, "en"));
const finishes = [];
const ids = new Set();
for (const file of files) {
  const extension = path.extname(file).toLowerCase();
  const name = path.basename(file, path.extname(file));
  const id = name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (ids.has(id)) throw new Error(`Duplicate finish: ${name}`);
  ids.add(id);
  const metadata = await sharp(path.join(source, file)).metadata();
  if (!metadata.width || !metadata.height) throw new Error(`Missing dimensions: ${file}`);
  await copyFile(path.join(source, file), path.join(destination, `${id}${extension}`));
  finishes.push({ id, name, src: `/assets/home/finishes/${id}${extension}`, width: metadata.width, height: metadata.height });
}
await writeFile(path.join(root, "src/content/homepage-finishes.json"), `${JSON.stringify(finishes, null, 2)}\n`);
console.log(`Prepared ${finishes.length} original finish photographs and their manifest.`);
