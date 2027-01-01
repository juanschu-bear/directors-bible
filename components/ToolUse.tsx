'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { TOOL_EVENT, type ToolWish } from '@/lib/orders/wish'

/** Takes 1 tool of the toolbox into an order: the order window opens with its sentence in the wish. Without an open film there is no window, so the films come first. */
export function ToolUse({ wish, lang, className, label, children }: { wish: string; lang: string; className: string; label?: string; children: ReactNode }) {
  const router = useRouter()
  return (
    <button type="button" className={className} aria-label={label} onClick={() => {
      const free = window.dispatchEvent(new CustomEvent<ToolWish>(TOOL_EVENT, { detail: { wish }, cancelable: true }))
      if (free) router.push(`/${lang}#films`)
    }}>{children}</button>
  )
}
