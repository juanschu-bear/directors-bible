// The sign of Director's OS: a clapperboard whose striped stick is the lid of an eye.
// The app icons in app/ and public/icons are drawn from the same shapes, so a new sign means changing both.
const LENS = 'M16,56 L45.04,47.67 A16.5,16.5 0 1 0 58.76,43.73 L87.1,35.6 C91,62 72,85 51,85 C34,85 22,75 16,56 Z'
const STICK = 'M3,-16 H71 A3,3 0 0 1 74,-13 V-6 A3,3 0 0 1 71,-3 H3 A3,3 0 0 1 0,-6 V-13 A3,3 0 0 1 3,-16 Z M13.5,-14.2 L10.61,-4.8 H17.11 L20,-14.2 Z M25.5,-14.2 L22.61,-4.8 H29.11 L32,-14.2 Z M37.5,-14.2 L34.61,-4.8 H41.11 L44,-14.2 Z M49.5,-14.2 L46.61,-4.8 H53.11 L56,-14.2 Z M61.5,-14.2 L58.61,-4.8 H65.11 L68,-14.2 Z M3.2,-9.5 a2.3,2.3 0 1 1 4.6,0 a2.3,2.3 0 1 1 -4.6,0 Z'

// id names the gradient, so every sign on one page needs its own.
export function BrandMark({ id }: { id: string }) {
  const g = `${id}-g`
  return (
    <svg className="bm" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="bm-a" />
          <stop offset=".55" className="bm-b" />
          <stop offset="1" className="bm-c" />
        </linearGradient>
      </defs>
      <g transform="translate(2.9 1.3)" fill={`url(#${g})`}>
        <g className="bm-lid"><path d={LENS} /><circle cx="60.5" cy="54.5" r="5" /></g>
        <g transform="translate(16 56) rotate(-16)"><g className="bm-stk" transform="rotate(-8)"><path fillRule="evenodd" d={STICK} /></g></g>
      </g>
    </svg>
  )
}
