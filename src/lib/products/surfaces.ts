/** Match legacy surface spellings without changing their stored labels. */
export function surfaceKey(value: string) {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

export function surfaceLabel(value: string) {
  return surfaceKey(value) === "fullbody" ? "Full body" : value.trim();
}

// Public list visibility only. Keep the taxonomy and product assignments intact
// so administrators can still find and edit every stored surface.
const hiddenPublicSurfaces = new Set([
  "Double digital", "Plain Matt", "PGVT", "Porcelain", "Normal Matt", "Full body", "Terrazzo Matt",
].map(surfaceKey));

export function isPublicSurface(value: string) {
  return !hiddenPublicSurfaces.has(surfaceKey(value));
}
