import data from '@/data/rules.json'

type L = { de: string; en: string; es: string }
export type Rule = { id: string; cat: L; title: L; severity: 'blocker' | 'warnung'; promptText: string; checkText: string; applies: L }

// Seed rules from the approved Story Bible. Replaced by the database in M1 backend.
export const rules = data as Rule[]
