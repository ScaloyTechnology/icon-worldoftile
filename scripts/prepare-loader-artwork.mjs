// Prepare display-sized copies of the existing logo without altering its artwork.
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const brand = new URL("../public/brand/", import.meta.url);
const source = await sharp(fileURLToPath(new URL("icon-loader-source.png", brand)))
  .resize({ width: 1536 }).png().toBuffer();
await sharp(source).toFile(fileURLToPath(new URL("icon-loader-optimized.png", brand)));
const scale = 200 / 2498;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="648" height="664" viewBox="-8 -8 216 221.44">
  <defs><filter id="outline" filterUnits="userSpaceOnUse" x="-8" y="-8" width="216" height="221.44">
    <feMorphology in="SourceAlpha" operator="erode" radius=".55" result="inside"/>
    <feComposite in="SourceAlpha" in2="inside" operator="out" result="edge"/>
    <feFlood flood-color="#272424"/><feComposite in2="edge" operator="in"/>
  </filter></defs>
  <image href="data:image/png;base64,${source.toString("base64")}" x="${-1001 * scale}" y="${-967 * scale}" width="${4500 * scale}" height="${4500 * scale}" filter="url(#outline)"/>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL("icon-loader-outline.png", brand)));

// Flatten the ink into a padded, display-sized image. The browser can move this
// completed logo without scaling a live SVG mask or its oversized wave path.
const filled = svg.replace(
  /<feMorphology[\s\S]*?<feFlood/,
  "<feFlood",
).replace('in2="edge"', 'in2="SourceAlpha"');
await sharp(Buffer.from(filled)).png().toFile(fileURLToPath(new URL("icon-loader-fill.png", brand)));
