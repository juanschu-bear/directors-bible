export const ratios = ['16:9','9:16','1:1'] as const
export function dimensions(ratio: string) {
  const [x,y] = ratio.split(':').map(Number)
  if (!/^\d+:\d+$/.test(ratio) || !(x/y >= 0.1 && x/y <= 10)) throw new Error('unsupported_format')
  const factor = Math.min(1080 / Math.min(x,y), 1920 / Math.max(x,y))
  return { width: 2*Math.round(factor*x/2), height: 2*Math.round(factor*y/2) }
}
