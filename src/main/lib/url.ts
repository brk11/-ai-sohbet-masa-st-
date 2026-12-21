/** Base URL ile alt yolu güvenli birleştirir (çift eğik çizgi olmamasını sağlar). */
export function joinUrl(base: string, path: string): string {
  const b = (base || '').replace(/\/+$/, '')
  const p = path.replace(/^\/+/, '')
  return b ? `${b}/${p}` : `/${p}`
}
