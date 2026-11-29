'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

// Every button that sends a form answers the press: it shows that it is working, then confirms with a check mark.
export function SubmitButton({ className = 'btn ghost', style, children, disabled }: { className?: string; style?: CSSProperties; children: ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus()
  const was = useRef(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (pending) { was.current = true; return }
    if (!was.current) return
    was.current = false
    setDone(true)
    const id = setTimeout(() => setDone(false), 2600)
    return () => clearTimeout(id)
  }, [pending])
  return () => clearTimeout(id)
    }
    was.current = pending
  }, [pending])
  useEffect(() => { if (pending) was.current = true; else if (!done) was.current = false }, [pending, done])
  return (
    <button type="submit" className={`${className} sb${pending ? ' is-pending' : ''}${done ? ' is-done' : ''}`} style={style} disabled={disabled || pending} aria-busy={pending}>
      <span className="sb-label">{children}</span>
      <span className="sb-mark" aria-hidden="true">{pending ? <i className="sb-spin"></i> : done ? '✓' : null}</span>
      <span className="sr-only" role="status">{done ? '✓' : ''}</span>
    </button>
  )
}
