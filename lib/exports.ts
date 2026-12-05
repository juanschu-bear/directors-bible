// Pure formatters: safe to test without a database or request context.
export type ExportShot = {
  no: number; size: string; angle: string; move: string; dur: number; desc: string;
  action: string; purpose: string; attach: string; vo: string | null;
}
export function plannerExcerpt(shots: ExportShot[]): string {
  return [...shots].sort((a,b) => a.no-b.no).map((s) => [
    `Shot ${s.no}`, `Size: ${s.size}`, `Angle: ${s.angle}`, `Camera movement: ${s.move}`,
    `Duration: ${s.dur} s`, `Image and action: ${s.desc}\n${s.action}`,
    `Narrative purpose: ${s.purpose}`, `Reference images: ${s.attach}`, `Dialogue: ${s.vo ?? '—'}`,
  ].join('\n')).join('\n\n') + '\n'
}
export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  // Prevent spreadsheet formula execution, even after leading whitespace.
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"','""')}"`
}
export function shotTableCsv(shots: Record<string, unknown>[]): string {
  const columns = ['id','project_id','no','act','actName','actSub','desc','action','size','angle','move','dur','purpose','prompt','attach','vo','stillStatus','clipStatus','notes','image_model','video_model','needs_recheck','created_at','clip_review_state','review_revision']
  return '\uFEFF' + [columns.map(csvCell).join(','), ...shots.map((shot) => columns.map((key) => csvCell(shot[key])).join(','))].join('\r\n') + '\r\n'
}
export function parseShotNumbers(value: string | null): number[] {
  if (!value || !/^\d+(,\d+)*$/.test(value)) throw new Error('Use comma-separated shot numbers')
  const numbers = [...new Set(value.split(',').map(Number))]
  if (numbers.length > 500 || numbers.some((n) => !Number.isSafeInteger(n) || n < 1)) throw new Error('Invalid shot numbers')
  return numbers.sort((a,b) => a-b)
}
