import { redirect } from 'next/navigation'
import { getLocale } from '../dictionaries'

export const instant = false

// All films now live on the start page, under "What you produce". The old address still leads there.
export default async function ProjectsPage() {
  redirect(`/${await getLocale()}#films`)
}
