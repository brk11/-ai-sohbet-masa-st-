// OpenAI uyumlu sağlayıcı (varsayılan: NVIDIA integrate.api.nvidia.com)
import { sleep, truncate } from './util.mjs'

export class ProviderError extends Error {
  constructor(message, meta = {}) {
    super(message)
    this.name = 'ProviderError'
    this.status = meta.status
    this.retryable = Boolean(meta.retryable)
  }
}

export function isAbortError(err) {
  return Boolean(err) && (err.name === 'AbortError' || err.code === 'ABORT_ERR')
}

function makeFirstByteSignal(external, ms = 45000) {
  const controller = new AbortController()
  let timer = null
  let timedOut = false
  if (external) {
    if (external.aborted) controller.abort(external.reason)
    else external.addEventListener('abort', () => controller.abort(external.reason), { once: true })
  }
  if (ms > 0) {
    timer = setTimeout(() => {
      timedOut = true
      controller.abort(new Error('first-byte-timeout'))
    }, ms)
  }
  return {
    signal: controller.signal,
    clear() {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    },
    wasTimeout() {
      return timedOut
    },
  }
}

export function joinUrl(base, p) {
  const b = String(base || '').replace(/\/+$/, '')
  const pp = String(p || '').replace(/^\/+/, '')
  return b ? `${b}/${pp}` : `/${pp}`
}

// Düşünen modeller NVIDIA'da bazen yanıt yerine sadece düşünme üretir.
// Varsayılan olarak (thinking=false) bu modellerde düşünmeyi kapat.
const THINKING_MODEL_RE = /(^|\/)(qwen|qwq|deepseek|nemotron|kimi|glm|minimax|ernie|hunyuan|ring|seed-oss)/i

export function shouldDisableThinking(cfg) {
  if (cfg.thinking) return false
  if (/integrate\.api\.nvidia\.com/i.test(String(cfg.baseUrl || ''))) return true
  return THINKING_MODEL_RE.test(String(cfg.model || ''))
}

const STATUS_MESSAGES = {
  400: 'İstek geçersiz kabul edildi (400). Model adını ve parametreleri kontrol edin.',
  401: 'API anahtarı geçersiz veya eksik (401). /key ile anahtarınızı kontrol edin.',
  403: 'Erişim reddedildi (403). Anahtarınızın bu modele erişim yetkisi olmayabilir.',
  404: 'Adres veya model bulunamadı (404). /model ve /set baseurl değerlerini kontrol edin.',
  410: 'Model kullanımdan kaldırılmış (410). /model ile başka bir model seçin.',
  422: 'İstek doğrulanamadı (422). Gönderilen parametreleri kontrol edin.',
  429: 'Hız limiti aşıldı (429). Kısa bir süre bekleyip tekrar deneyin.',
  500: 'Sunucu tarafında hata (500). Lütfen daha sonra tekrar deneyin.',
  502: 'Ara sunucu hatası (502). Lütfen daha sonra tekrar deneyin.',
  503: 'Servis şu an kullanılamıyor (503). Lütfen daha sonra tekrar deneyin.',
  504: 'Sunucu yanıt vermedi (504). Model geçici olarak yanıt veremiyor; biraz sonra tekrar deneyin.',
}
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])
const DEGRADED_MESSAGE =
  'Bu model şu anda NVIDIA sunucularında geçici olarak kullanılamıyor (DEGRADED). İstek sizin ayarlarınızdan kaynaklanmıyor. /model ile farklı bir model seçin veya biraz sonra tekrar deneyin.'

function extractDetail(body) {
  try {
    const j = JSON.parse(body)
    const d = j?.error?.message ?? j?.detail ?? j?.message
    if (typeof d === 'string' && d.trim()) return ` — ${d.trim().slice(0, 300)}`
  } catch {
    // düz metin
  }
  const t = (body || '').trim()
  return t ? ` — ${t.slice(0, 300)}` : ''
}

function statusToMessage(status, bodyText) {
  if (status === 400 && /DEGRADED function cannot be invoked/i.test(bodyText)) {
    return new ProviderError(DEGRADED_MESSAGE, { status, retryable: false })
  }
  const base = STATUS_MESSAGES[status] ?? `Sunucu hata döndürdü (HTTP ${status}).`
  return new ProviderError(base + extractDetail(bodyText), { status, retryable: RETRYABLE_STATUS.has(status) })
}

function networkError(err) {
  const e = err
  const code = e?.cause?.code ?? e?.code
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new ProviderError('Sunucu adresi çözümlenemedi. İnternet bağlantınızı ve baseurl ayarını kontrol edin.')
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'ECONNABORTED') {
    return new ProviderError('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin. Sorun sürerse farklı bir model deneyin.', { retryable: true })
  }
  if (code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT' || e?.name === 'TimeoutError') {
    return new ProviderError('Bağlantı zaman aşımına uğradı. İnternet bağlantınızı kontrol edin.', { retryable: true })
  }
  if (typeof e?.message === 'string' && e.message.includes('fetch failed')) {
    return new ProviderError('İnternet bağlantısı kurulamadı. Bağlantınızı ve baseurl ayarını kontrol edin.', { retryable: true })
  }
  return new ProviderError(`Bağlantı hatası: ${e?.message ?? String(err)}`, { retryable: false })
}

function headers(cfg) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey || ''}`,
    Accept: 'application/json',
  }
}

function buildBody(cfg, messages, { stream, tools, temperature, maxTokens }) {
  const body = {
    model: cfg.model,
    messages,
    stream,
    temperature: temperature ?? cfg.temperature,
    max_tokens: maxTokens ?? cfg.maxTokens,
  }
  if (shouldDisableThinking(cfg)) body.chat_template_kwargs = { enable_thinking: false }
  if (tools && tools.length > 0) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  return body
}

function mapUsage(u) {
  if (!u || typeof u !== 'object') return undefined
  const promptTokens = Number(u.prompt_tokens ?? u.promptTokens ?? 0) || 0
  const completionTokens = Number(u.completion_tokens ?? u.completionTokens ?? 0) || 0
  if (!promptTokens && !completionTokens) return undefined
  return { promptTokens, completionTokens }
}

function parseToolCalls(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((tc) => ({
      id: tc?.id || '',
      name: tc?.function?.name || tc?.name || '',
      arguments: typeof tc?.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc?.function?.arguments ?? {}),
    }))
    .filter((t) => t.name)
}

/**
 * Akışlı sohbet tamamlama.
 * handlers: { onDelta(text), onReasoning(text) }
 * Döner: { finishReason, content, reasoning, toolCalls, usage }
 */
export async function chatStream(cfg, messages, opts = {}, handlers = {}, signal) {
  const url = joinUrl(cfg.baseUrl, 'chat/completions')
  const body = buildBody(cfg, messages, { stream: true, tools: opts.tools })
  const firstByte = makeFirstByteSignal(signal, 45000)
  let res
  try {
    res = await fetch(url, { method: 'POST', headers: headers(cfg), body: JSON.stringify(body), signal: firstByte.signal })
  } catch (err) {
    firstByte.clear()
    if (firstByte.wasTimeout()) throw new ProviderError('Sunucu yanıt vermeye başlamadı (45 sn). Model şu an yanıt vermiyor; /model ile farklı bir model seçin.', { retryable: false })
    if (isAbortError(err)) throw err
    throw networkError(err)
  }
  if (!res.ok) { firstByte.clear(); throw statusToMessage(res.status, await res.text().catch(() => '')) }
  if (!res.body) { firstByte.clear(); throw new ProviderError('Sunucu boş yanıt döndürdü.') }

  const contentType = String(res.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('application/json')) {
    firstByte.clear()
    // Sunucu akış yerine düz JSON döndürdüyse
    const json = await res.json().catch(() => null)
    if (!json) throw new ProviderError('Sunucu geçersiz JSON döndürdü.')
    const choice = json.choices?.[0]
    const msg = choice?.message ?? {}
    const content = typeof msg.content === 'string' ? msg.content : ''
    const reasoning = String(msg.reasoning_content ?? msg.reasoning ?? '')
    if (reasoning && handlers.onReasoning) handlers.onReasoning(reasoning)
    if (content && handlers.onDelta) handlers.onDelta(content)
    return {
      finishReason: choice?.finish_reason ?? null,
      content,
      reasoning,
      toolCalls: parseToolCalls(msg.tool_calls),
      usage: mapUsage(json.usage),
    }
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let reasoning = ''
  let finishReason = null
  let usage
  const acc = new Map()

  const processLine = (rawLine) => {
    const trimmed = rawLine.trim()
    if (!trimmed || !trimmed.startsWith('data:')) return
    const data = trimmed.slice(5).trim()
    if (!data || data === '[DONE]') return
    let json
    try {
      json = JSON.parse(data)
    } catch {
      return
    }
    if (json?.error) {
      const msg = typeof json.error === 'string' ? json.error : json.error?.message || 'Akış sırasında API hatası.'
      throw new ProviderError(String(msg).slice(0, 400))
    }
    if (json.usage) usage = json.usage
    const choice = json.choices?.[0]
    if (!choice) return
    const delta = choice.delta ?? choice.message ?? {}

    const think =
      typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string'
          ? delta.reasoning
          : ''
    if (think) {
      reasoning += think
      handlers.onReasoning?.(think)
    }

    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content
      handlers.onDelta?.(delta.content)
    } else if (Array.isArray(delta.content)) {
      for (const part of delta.content) {
        if (part?.type === 'text' && typeof part.text === 'string' && part.text) {
          content += part.text
          handlers.onDelta?.(part.text)
        }
      }
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const i = typeof tc.index === 'number' ? tc.index : 0
        const cur = acc.get(i) ?? { id: '', name: '', arguments: '' }
        if (tc.id) cur.id = tc.id
        if (tc.function?.name) cur.name += tc.function.name
        if (tc.function?.arguments) cur.arguments += tc.function.arguments
        acc.set(i, cur)
      }
    }
    if (choice.finish_reason) finishReason = choice.finish_reason
  }

  let clearedFirstByte = false
  const clearFirstByteOnce = () => {
    if (!clearedFirstByte) {
      clearedFirstByte = true
      firstByte.clear()
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      clearFirstByteOnce()
      buffer += decoder.decode(value, { stream: true })
      let idx
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 1)
        processLine(line)
      }
    }
  } catch (err) {
    clearFirstByteOnce()
    if (firstByte.wasTimeout()) throw new ProviderError('Sunucu yanıt vermeye başlamadı (45 sn). Model şu an yanıt vermiyor; /model ile farklı bir model seçin.', { retryable: false })
    if (isAbortError(err) || err instanceof ProviderError) throw err
    throw networkError(err)
  }
  clearFirstByteOnce()
  if (buffer.trim()) processLine(buffer)

  const toolCalls = [...acc.values()].filter((t) => t.name)
  return { finishReason, content, reasoning, toolCalls, usage: mapUsage(usage) }
}

function stripThinkBlocks(text) {
  return String(text ?? '')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
    .trim()
}

/** Akışsız tamamlama (özet, başlık, test gibi işler için). */
export async function complete(cfg, messages, opts = {}, signal) {
  const url = joinUrl(cfg.baseUrl, 'chat/completions')
  const body = buildBody(cfg, messages, {
    stream: false,
    temperature: opts.temperature,
    maxTokens: opts.maxTokens,
  })
  const firstByte = makeFirstByteSignal(signal, 45000)
  let res
  try {
    res = await fetch(url, { method: 'POST', headers: headers(cfg), body: JSON.stringify(body), signal: firstByte.signal })
  } catch (err) {
    firstByte.clear()
    if (firstByte.wasTimeout()) throw new ProviderError('Sunucu yanıt vermeye başlamadı (45 sn). Model şu an yanıt vermiyor; /model ile farklı bir model seçin.', { retryable: false })
    if (isAbortError(err)) throw err
    throw networkError(err)
  }
  if (!res.ok) { firstByte.clear(); throw statusToMessage(res.status, await res.text().catch(() => '')) }
  const json = await res.json().catch(() => null)
  firstByte.clear()
  const msg = json?.choices?.[0]?.message?.content
  if (typeof msg === 'string') return stripThinkBlocks(msg)
  if (Array.isArray(msg)) {
    return stripThinkBlocks(
      msg
        .filter((p) => p?.type === 'text')
        .map((p) => p.text)
        .join(''),
    )
  }
  return ''
}

export async function listModels(cfg, signal) {
  const url = joinUrl(cfg.baseUrl, 'models')
  let res
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.apiKey || ''}`, Accept: 'application/json' },
      signal: signal ?? AbortSignal.timeout(20000),
    })
  } catch (err) {
    if (isAbortError(err)) throw err
    throw networkError(err)
  }
  if (!res.ok) throw statusToMessage(res.status, await res.text().catch(() => ''))
  const json = await res.json().catch(() => null)
  return [...new Set((json?.data || []).map((m) => m?.id).filter((id) => typeof id === 'string' && id))].sort()
}

/** AI Sohbet uygulamasındaki testConnection mantığıyla aynı. */
export async function testConnection(cfg) {
  try {
    const res = await fetch(joinUrl(cfg.baseUrl, 'models'), {
      headers: { Authorization: `Bearer ${cfg.apiKey || ''}` },
      signal: AbortSignal.timeout(15000),
    })
    if (res.ok) {
      const json = await res.json().catch(() => null)
      const count = Array.isArray(json?.data) ? json.data.length : 0
      return { ok: true, message: count > 0 ? `Bağlantı başarılı. Sunucuda ${count} model erişilebilir.` : 'Bağlantı başarılı.' }
    }
    if (res.status === 404) {
      const reply = await complete(
        { ...cfg, temperature: 0, maxTokens: 16 },
        [{ role: 'user', content: 'ping' }],
        {},
        AbortSignal.timeout(20000),
      )
      return { ok: true, message: `Bağlantı başarılı. Model yanıt verdi: "${truncate(reply.replace(/\s+/g, ' '), 40)}"` }
    }
    const err = statusToMessage(res.status, await res.text().catch(() => ''))
    return { ok: false, message: err.message }
  } catch (err) {
    if (err instanceof ProviderError) return { ok: false, message: err.message }
    if (err?.name === 'TimeoutError') return { ok: false, message: 'İstek zaman aşımına uğradı. Bağlantınızı kontrol edip tekrar deneyin.' }
    return { ok: false, message: networkError(err).message }
  }
}

/** Geçici ağ/sunucu hatalarında bekleyip yeniden dener. */
export async function withRetry(fn, { signal, maxRetries = 2, onRetry, shouldRetry } = {}) {
  let attempt = 0
  while (true) {
    try {
      return await fn()
    } catch (err) {
      attempt++
      const canRetry =
        attempt <= maxRetries &&
        !signal?.aborted &&
        !isAbortError(err) &&
        Boolean(err?.retryable) &&
        (shouldRetry ? Boolean(shouldRetry()) : true)
      if (!canRetry) throw err
      onRetry?.(attempt, maxRetries, err.message)
      await sleep(1200 * attempt, signal)
    }
  }
}
