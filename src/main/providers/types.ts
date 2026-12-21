import type { ApiTestResult } from '../../shared/types'

export interface ProviderConfig {
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  maxTokens: number
}

export type ApiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface ApiToolCallReq {
  id: string
  name: string
  arguments: string
}

export interface ApiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | ApiContentPart[]
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
  tool_call_id?: string
}

export interface OpenAITool {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export interface StreamResult {
  finishReason: string | null
  content: string
  /** Düşünen modellerin (ör. qwen) yanıt öncesi ürettiği düşünme metni */
  reasoning?: string
  toolCalls: ApiToolCallReq[]
  usage?: { promptTokens?: number; completionTokens?: number }
}

export interface StreamHandlers {
  onDelta(text: string): void
  onReasoning?(text: string): void
}

/**
 * Provider soyutlaması: başka bir API eklemek için bu arayüzü uygulayan
 * tek bir dosya yazmak ve registry'e bir satır eklemek yeterlidir.
 */
export interface Provider {
  readonly name: string
  chatStream(
    cfg: ProviderConfig,
    messages: ApiChatMessage[],
    opts: { tools?: OpenAITool[] },
    handlers: StreamHandlers,
    signal: AbortSignal,
  ): Promise<StreamResult>
  complete(cfg: ProviderConfig, messages: ApiChatMessage[], signal: AbortSignal): Promise<string>
  testConnection?(cfg: ProviderConfig): Promise<ApiTestResult>
}
