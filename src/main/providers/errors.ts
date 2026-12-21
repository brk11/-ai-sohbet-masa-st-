export class ProviderError extends Error {}

export function isAbortError(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as any).name === 'AbortError'
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'İstek geçersiz kabul edildi (400). Model adını ve parametreleri kontrol edin.',
  401: 'API anahtarı geçersiz veya eksik (401). Ayarlar > API bölümünden anahtarınızı kontrol edin.',
  403: 'Erişim reddedildi (403). Anahtarınızın bu modele erişim yetkisi olmayabilir.',
  404: 'Adres veya model bulunamadı (404). Base URL ve model adını kontrol edin.',
  422: 'İstek doğrulanamadı (422). Gönderilen parametreleri kontrol edin.',
  429: 'Hız limiti aşıldı (429). Kısa bir süre bekleyip tekrar deneyin.',
  500: 'Sunucu tarafında hata (500). Lütfen daha sonra tekrar deneyin.',
  502: 'Ara sunucu hatası (502). Lütfen daha sonra tekrar deneyin.',
  503: 'Servis şu an kullanılamıyor (503). Lütfen daha sonra tekrar deneyin.',
  504: 'Sunucu yanıt vermedi (504). Model geçici olarak yanıt veremiyor; biraz sonra tekrar deneyin.',
  410: 'Model kullanımdan kaldırılmış (410). Ayarlar > API bölümünden başka bir model seçin.',
}

/** NVIDIA NIM, fonksiyonu geçici olarak devre dışı olan modeller için 400 + DEGRADED döndürür. */
function isDegraded(body: string): boolean {
  return /DEGRADED function cannot be invoked/i.test(body)
}

const DEGRADED_MESSAGE =
  'Bu model şu anda NVIDIA sunucularında geçici olarak kullanılamıyor (DEGRADED). ' +
  'İstek sizin ayarlarınızdan kaynaklanmıyor. Ayarlar > API bölümünden farklı bir model seçin veya biraz sonra tekrar deneyin.'

function extractDetail(body: string): string {
  try {
    const j = JSON.parse(body)
    const d = j?.error?.message ?? j?.detail ?? j?.message
    if (typeof d === 'string' && d.trim()) return ` — ${d.trim().slice(0, 300)}`
  } catch {
    /* düz metin olabilir */
  }
  const t = (body || '').trim()
  return t ? ` — ${t.slice(0, 300)}` : ''
}

export async function statusToMessage(status: number, bodyText: string): Promise<ProviderError> {
  if (status === 400 && isDegraded(bodyText)) return new ProviderError(DEGRADED_MESSAGE)
  const base = STATUS_MESSAGES[status] ?? `Sunucu hata döndürdü (HTTP ${status}).`
  return new ProviderError(base + extractDetail(bodyText))
}

export function networkError(err: unknown): ProviderError {
  const e = err as any
  const code = e?.cause?.code ?? e?.code
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new ProviderError('Sunucu adresi çözümlenemedi. İnternet bağlantınızı ve Base URL ayarını kontrol edin.')
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'ECONNABORTED') {
    return new ProviderError('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin. Sorun sürerse farklı bir model deneyin.')
  }
  if (code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT') {
    return new ProviderError('Bağlantı zaman aşımına uğradı. İnternet bağlantınızı kontrol edin.')
  }
  if (typeof e?.message === 'string' && e.message.includes('fetch failed')) {
    return new ProviderError('İnternet bağlantısı kurulamadı. Bağlantınızı ve Base URL adresini kontrol edin.')
  }
  return new ProviderError(`Bağlantı hatası: ${e?.message ?? String(err)}`)
}

/** Herhangi bir provider hatasını kullanıcıya gösterilecek Türkçe mesaja çevirir. */
export function describeProviderError(err: unknown): string {
  if (err instanceof ProviderError) return err.message
  const e = err as any
  if (e?.name === 'TimeoutError') return 'İstek zaman aşımına uğradı. Bağlantınızı kontrol edip tekrar deneyin.'
  if (isAbortError(err)) return 'İstek iptal edildi.'
  return e?.message ? String(e.message) : 'Beklenmeyen bir hata oluştu.'
}
