export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function fmtBytes(b: number): string {
  if (!Number.isFinite(b) || b < 0) return ''
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

export function estTokens(text: string): number {
  return Math.max(0, Math.ceil((text?.length ?? 0) / 4))
}

export function timeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function dateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })
  } catch {
    return ''
  }
}

export function trLower(s: string): string {
  return (s ?? '').toLocaleLowerCase('tr')
}

export interface HighlightPart {
  text: string
  hit: boolean
}

export function highlightParts(text: string, query: string): HighlightPart[] {
  const q = (query ?? '').trim()
  if (!q) return [{ text, hit: false }]
  const terms = q.split(/\s+/).filter((t) => t.length > 0).map(escapeRe)
  if (terms.length === 0) return [{ text, hit: false }]
  const re = new RegExp(`(${terms.join('|')})`, 'gi')
  const parts: HighlightPart[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) parts.push({ text: text.slice(last, i), hit: false })
    parts.push({ text: m[0], hit: true })
    last = i + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false })
  return parts
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
