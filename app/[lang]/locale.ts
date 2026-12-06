/**
 * The language of a Server Action. Server Actions can't read the root parameter `lang` (Next.js: next/root-params works in Server
 * Components only), so the page that knows it binds it into the action, and the action checks it here.
 */
export type ActionLocale = 'de' | 'en' | 'es'
export const actionLocale = (value: unknown): ActionLocale => (value === 'en' || value === 'es' ? value : 'de')
