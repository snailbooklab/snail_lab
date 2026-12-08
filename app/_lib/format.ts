/* Small formatting helpers shared by the public page queries. */

const TONES: { a: string; b: string }[] = [
  { a: "#52b79a", b: "#1f6f5c" },
  { a: "#7acda8", b: "#2e8f6b" },
  { a: "#4fa98c", b: "#1c5c46" },
  { a: "#62c0a0", b: "#227a5e" },
];

/** Deterministic warm tone from a slug, so cards look consistent per item. */
export function toneFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** ISO timestamp → KST 기준 "YYYY.MM.DD" (SSR UTC와 브라우저 KST 간 하이드레이션 불일치 방지). */
export function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms + KST_OFFSET_MS);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Normalize a slug coming from a route param for DB lookup.
 * Decodes percent-encoding (some runtimes hand params still-encoded) and
 * normalizes Hangul to NFC so it matches the stored slug.
 */
export function normalizeSlug(raw: string): string {
  let s = raw;
  try {
    s = decodeURIComponent(raw); // no-op if already decoded; only throws on malformed %
  } catch {
    /* keep raw */
  }
  return s.normalize("NFC");
}
