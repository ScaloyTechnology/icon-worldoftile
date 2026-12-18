import "server-only";
import { stat } from "node:fs/promises";
import path from "node:path";

// The original stays in the project root. Prefer the smaller Full HD web copy.
// This resolver also supports the player's fallback if static serving fails.
const candidates = [
  "public/videos/icon-home-hero-hd.mp4",
  "WhatsApp Video 2026-12-17 at 3.43.01 PM.mp4",
];

export async function getHeroVideoAsset() {
  for (const relative of candidates) {
    const filename = path.join(process.cwd(), relative);
    try {
      const info = await stat(filename);
      if (info.isFile() && info.size > 0) return { filename, size: info.size, modifiedAt: info.mtime };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return null;
}
