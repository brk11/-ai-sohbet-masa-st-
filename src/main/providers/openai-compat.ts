import { joinUrl } from '../lib/url'
import { ProviderError, networkError, statusToMessage } from './errors'
import type {
  ApiChatMessage,
  ApiToolCallReq,
  OpenAITool,
  Provider,
  ProviderConfig,
  StreamHandlers,
  StreamResult,
} from './types'
import type { ApiTestResult } from '../../shared/types'

interface DeltaToolCall {
  index?: number
  id?: string
  function?: { name?: string; arguments?: string }
}

/**
 * Düşünen modeller (qwen, nemotron, deepseek-r1 vb.) yanıttan önce uzun bir
 * reasoning_content üretir. Bu metin token sınırını doldurursa asıl yanıt hiç
 * gelmez ve ekranda boş balon kalır. vLLM tabanlı sunucular (NVIDIA NIM dahil)
 * chat_template_kwargs.enable_thinking=false ile düşünmeyi kapatmayı destekler.
 */
const THINKING_MODEL_RE = /(^|\/)(qwen|qwq|deepseek|nemotron|kimi|glm|minimax|ernie|hunyuan|ring|seed-oss)/i

function shouldDisableThinking(cfg: ProviderConfig): boolean {
  if (/integrate\.api\.nvidia\.com/i.test(cfg.baseUrl)) return true
  return THINKING_MODEL_RE.test(cfg.model)
}

interface Choice {
  delta?: {
    content?: string | null
    reasoning_content?: string | null
    reasoning?: string | null
    tool_calls?: DeltaToolCall[]
  }
  finish_reason?: string | null
}

/**
 * OpenAI uyumlu /chat/completions uç noktası için provider.
 * NVIDIA Nemotron dahil tüm OpenAI uyumlu servislerle çalışır.
 */
export class OpenAICompatProvider implements Provider {
  readonly name = 'openai-compat'

  private headers(cfg: ProviderConfig): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: 'application/json',
    }
  }

  async chatStream(
    cfg: ProviderConfig,
    messages: ApiChatMessage[],
    opts: { tools?: OpenAITool[] },
    handlers: StreamHandlers,
    signal: AbortSignal,
  ): Promise<StreamResult> {
    const url = joinUrl(cfg.baseUrl, 'chat/completions')
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages,
      stream: true,
      temperature: cfg.temperature,
      max_tokens: cfg.maxTokens,
    }
    if (shouldDisableThinking(cfg)) body.chat_template_kwargs = { enable_thinking: false }
    if (opts.tools && opts.tools.length > 0) {
      body.tools = opts.tools
      body.tool_choice = 'auto'
    }

    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: this.headers(cfg),
        body: JSON.stringify(body),
        signal,
      })
    } catch (err) {
      throw networkError(err)
    }
    if (!res.ok) throw await statusToMessage(res.status, await res.text().catch(() => ''))
    if (!res.body) throw new ProviderError('Sunucu boş yanıt döndürdü.')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let reasoning = ''
    let finishReason: string | null = null
    const acc = new Map<number, ApiToolCallReq>()
    let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined

    const processLine = (rawLine: string) => {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) return
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') return
      let json: any
      try {
        json = JSON.parse(data)
      } catch {
        return
      }
      if (json.usage) usage = json.usage
      const choice: Choice | undefined = json.choices?.[0]
      if (!choice) return
      const delta = choice.delta ?? {}
      // Düşünen modeller (qwen, nemotron reasoning vb.) asıl yanıttan önce
      // reasoning_content / reasoning alanında düşünme metni gönderir. Bu metin
      // yanıt sayılmaz; ayrı toplanır ki boş balon ve "cevap yok" durumu oluşmasın.
      const think =
        (typeof delta.reasoning_content === 'string' ? delta.reasoning_content : null) ??
        (typeof delta.reasoning === 'string' ? delta.reasoning : null)
      if (think && think.length > 0) {
        reasoning += think
        handlers.onReasoning?.(think)
      }
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        content += delta.content
        handlers.onDelta(delta.content)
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

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx: number
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 1)
          processLine(line)
        }
      }
    } catch (err) {
      // Kullanıcı durdurduysa ham hatayı ilet; ağ kesintisiyse anlaşılır mesaja çevir.
      if ((err as any)?.name === 'AbortError') throw err
      throw networkError(err)
    }
    if (buffer.trim().length > 0) processLine(buffer)

    const toolCalls = [...acc.values()].filter((t) => t.name)
    return {
      finishReason,
      content,
      reasoning,
      toolCalls,
      usage: usage
        ? { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens }
        : undefined,
    }
  }

  async complete(cfg: ProviderConfig, messages: ApiChatMessage[], signal: AbortSignal): Promise<string> {
    const url = joinUrl(cfg.baseUrl, 'chat/completions')
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages,
      stream: false,
      temperature: cfg.temperature,
      max_tokens: cfg.maxTokens,
    }
    if (shouldDisableThinking(cfg)) body.chat_template_kwargs = { enable_thinking: false }
    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: this.headers(cfg),
        body: JSON.stringify(body),
        signal,
      })
    } catch (err) {
      throw networkError(err)
    }
    if (!res.ok) throw await statusToMessage(res.status, await res.text().catch(() => ''))
    const json: any = await res.json().catch(() => null)
    const msg = json?.choices?.[0]?.message?.content
    if (typeof msg === 'string') return msg
    if (Array.isArray(msg)) {
      return msg
        .filter((p: any) => p?.type === 'text')
        .map((p: any) => p.text)
        .join('')
    }
    return ''
  }

  async testConnection(cfg: ProviderConfig): Promise<ApiTestResult> {
    try {
      const res = await fetch(joinUrl(cfg.baseUrl, 'models'), {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(15000),
      })
      if (res.ok) {
        const json: any = await res.json().catch(() => null)
        const count = Array.isArray(json?.data) ? json.data.length : 0
        return {
          ok: true,
          message:
            count > 0
              ? `Bağlantı başarılı. Sunucuda ${count} model erişilebilir.`
              : 'Bağlantı başarılı.',
        }
      }
      if (res.status === 404) {
        // /models uç noktası yoksa küçük bir tamamlama isteği ile dene
        const reply = await this.complete(
          { ...cfg, temperature: 0, maxTokens: 16 },
          [{ role: 'user', content: 'ping' }],
          AbortSignal.timeout(20000),
        )
        return { ok: true, message: `Bağlantı başarılı. Model yanıt verdi: "${reply.slice(0, 40)}"` }
      }
      const err = await statusToMessage(res.status, await res.text().catch(() => ''))
      return { ok: false, message: err.message }
    } catch (err: any) {
      return { ok: false, message: err?.message ?? 'Bağlantı testi başarısız oldu.' }
    }
  }
}
