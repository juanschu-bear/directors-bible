// Reads a {de,en,es} JSON column with a plain-string fallback.
export function loc(value: unknown, lang: string, fallback: string): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const v = (value as Record<string, unknown>)[lang]
    if (typeof v === 'string' && v.trim()) return v
  }
  return fallback
}
