// Küçük metin yardımcıları (bağımlılık yok)

export function stripAnsi(text) {
  return String(text ?? '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
}

export function truncate(text, max, suffix = '…') {
  const s = String(text ?? '')
  if (!Number.isFinite(max) || s.length <= max) return s
  if (max <= suffix.length) return suffix.slice(0, Math.max(0, max))
  return s.slice(0, max - suffix.length) + suffix
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

export function firstLine(text, max = 160) {
  const lines = String(text ?? '').split(/\r?\n/)
  for (const line of lines) {
    const t = line.trim()
    if (t) return truncate(t, max)
  }
  return ''
}

export function sanitizeSecret(text, secret) {
  const s = String(text ?? '')
  if (!secret || secret.length < 6) return s
  return s.split(secret).join('••••••')
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('İptal edildi.'), { name: 'AbortError' }))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(Object.assign(new Error('İptal edildi.'), { name: 'AbortError' }))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
