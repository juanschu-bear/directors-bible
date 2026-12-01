/** What earlier steps decided and later steps ask for: the direction step 1 recommends, and the script of step 3. */
export type ChainKnown = { recommendation?: number; script?: string }

/**
 * The fields of a writing step after the first, filled from what the steps before it produced.
 * A template may ask for the number of the chosen direction or for the approved script; the run takes the recommended direction.
 * A field nothing answers gives null: the run stops there and says which step needs the film maker, instead of writing on a guess.
 */
export function chainValues(placeholders: string[], known: ChainKnown): Record<string, string> | null {
  const values: Record<string, string> = {}
  for (const key of placeholders) {
    const value = /number|nummer|n[uú]mero/i.test(key) ? (known.recommendation ? String(known.recommendation) : '') : /script|skript|gui[oó]n/i.test(key) ? (known.script ?? '') : ''
    if (!value.trim()) return null
    values[key] = value
  }
  return values
}
