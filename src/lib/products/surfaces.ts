/** Match legacy surface spellings without changing their stored labels. */
export function surfaceKey(value: string) {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

export function surfaceLabel(value: string) {
  return surfaceKey(value) === "fullbody" ? "Full body" : value.trim();
}
