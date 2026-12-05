import { BrandMark } from '@/components/BrandMark'

// Shown the moment someone moves to another page, until that page is ready: the sign claps and blinks.
// The header stays in place, only the page below it waits.
export default function Loading() {
  return (
    <div className="dos-load" role="status" aria-label="Director's OS">
      <BrandMark id="bm-load" />
    </div>
  )
}
