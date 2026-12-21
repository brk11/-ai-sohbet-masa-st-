import { randomUUID } from 'node:crypto'
import type { AppContext } from '../appContext'
import type { Attachment, Message, ToolActivity } from '../../shared/types'
import type { ToolContext } from '../tools/types'
import { MEMORY_TOOL_NAME, memoryProposalToolDef } from '../tools/memoryTool'
import type { ApiChatMessage, ApiToolCallReq } from '../providers/types'
import { getProvider } from '../providers/registry'
import { ProviderError, describeProviderError, isAbortError } from '../providers/errors'
import { stripThinkBlocks } from '../lib/text'
import {
  buildApiMessages,
  buildSystemPrompt,
  extractAttachmentChunks,
  selectMemories,
} from './contextBuilder'
import { DEFAULT_TITLE } from '../../shared/constants'

const MAX_TOOL_ROUNDS = 6
const HISTORY_LIMIT = 40

/**
 * Sohbet akışını yönetir: mesaj kalıcılığı, bağlam oluşturma,
 * araç döngüsü, durdurma, yeniden oluşturma ve başlık üretimi.
 */
export class ChatService {
  private controllers = new Map<string, AbortController>()

  constructor(private ctx: AppContext) {}

  async send(
    chatId: string,
    content: string,
    attachments: Attachment[],
  ): Promise<{ userMessage: Message; assistantId: string }> {
    const clean = attachments.map(({ extracting, ...rest }) => rest)
    const userMessage = this.ctx.store.messages.insert({
      chatId,
      role: 'user',
      content,
      attachments: clean,
    })
    this.ctx.store.chats.touch(chatId)
    const assistantId = this.startAssistant(chatId)
    this.run(chatId, assistantId).catch((err) => console.error('[chat] akış hatası:', err))
    return { userMessage, assistantId }
  }

  async stop(chatId: string): Promise<void> {
    this.controllers.get(chatId)?.abort()
  }

  async regenerate(chatId: string): Promise<{ assistantId: string }> {
    const last = this.ctx.store.messages.lastByRole(chatId, 'assistant')
    if (last) this.ctx.store.messages.deleteMessage(last.id)
    const assistantId = this.startAssistant(chatId)
    this.run(chatId, assistantId).catch((err) => console.error('[chat] akış hatası:', err))
    return { assistantId }
  }

  async editAndResend(chatId: string, messageId: string, content: string): Promise<{ assistantId: string }> {
    const msg = this.ctx.store.messages.get(messageId)
    if (!msg || msg.chatId !== chatId || msg.role !== 'user') {
      throw new Error('Düzenlenecek kullanıcı mesajı bulunamadı.')
    }
    this.ctx.store.messages.updateContent(messageId, content)
    this.ctx.store.messages.deleteAfter(chatId, messageId)
    const assistantId = this.startAssistant(chatId)
    this.run(chatId, assistantId).catch((err) => console.error('[chat] akış hatası:', err))
    return { assistantId }
  }

  async testConnection() {
    const s = this.ctx.settings.info()
    const apiKey = this.ctx.settings.apiKey()
    if (!apiKey) {
      return { ok: false, message: 'API anahtarı kaydedilmemiş. Ayarlar > API bölümünden anahtarınızı kaydedin.' }
    }
    const provider = getProvider('openai-compat')
    return await provider.testConnection!({
      baseUrl: s.baseUrl,
      apiKey,
      model: s.model,
      temperature: 0.3,
      maxTokens: 16,
    })
  }

  // ---------- iç işleyiş ----------

  private startAssistant(chatId: string): string {
    const id = randomUUID()
    this.ctx.store.messages.insert({ id, chatId, role: 'assistant', content: '' })
    this.ctx.emit({ type: 'started', chatId, messageId: id })
    return id
  }

  private async run(chatId: string, assistantId: string): Promise<void> {
    const controller = new AbortController()
    this.controllers.set(chatId, controller)
    let full = ''
    let reasoning = ''
    let lastFinishReason: string | null = null
    const toolActivities: ToolActivity[] = []

    try {
      const settings = this.ctx.settings.info()
      const apiKey = this.ctx.settings.apiKey()
      if (!apiKey) {
        throw new ProviderError(
          'API anahtarı kaydedilmemiş. Ayarlar ekranını açın (Ctrl+,) ve API sekmesinden anahtarınızı kaydedin.',
        )
      }
      const cfg = {
        baseUrl: settings.baseUrl,
        apiKey,
        model: settings.model,
        temperature: settings.temperature,
        maxTokens: settings.maxTokens,
      }

      const chat = this.ctx.store.chats.get(chatId)
      if (!chat) throw new ProviderError('Sohbet bulunamadı.')
      const folder = chat.folderId ? this.ctx.store.folders.get(chat.folderId) : null

      const history = this.ctx.store.messages
        .listByChat(chatId)
        .filter(
          (m) =>
            m.id !== assistantId &&
            !m.error &&
            !(m.role === 'assistant' && !m.content.trim()),
        )
        .slice(-HISTORY_LIMIT)

      const recentUserText = history
        .filter((m) => m.role === 'user')
        .slice(-2)
        .map((m) => m.content)
        .join('\n')
      const memories = settings.memoryEnabled
        ? selectMemories(this.ctx.store.memories.listApproved(), recentUserText)
        : []

      const systemPrompt = buildSystemPrompt(settings, folder, memories)
      const apiMessages: ApiChatMessage[] = buildApiMessages(systemPrompt, history, settings.visionEnabled)

      const lastUser = [...history].reverse().find((m) => m.role === 'user')
      const chunkFiles = extractAttachmentChunks(lastUser?.attachments ?? null)
      const toolCtx: ToolContext = { chatId, getFileChunks: () => chunkFiles }

      const toolDefs = []
      if (settings.toolsEnabled) toolDefs.push(...this.ctx.tools.list())
      if (settings.memoryEnabled) toolDefs.push(memoryProposalToolDef)

      const provider = getProvider('openai-compat')
      let rounds = 0

      while (true) {
        let roundContent = ''
        const result = await provider.chatStream(
          cfg,
          apiMessages,
          { tools: toolDefs.length > 0 ? this.ctx.tools.schemas(toolDefs) : undefined },
          {
            onDelta: (d) => {
              roundContent += d
              full += d
              this.ctx.emit({ type: 'chunk', chatId, messageId: assistantId, delta: d })
            },
            onReasoning: (d) => {
              reasoning += d
              this.ctx.emit({ type: 'reasoning', chatId, messageId: assistantId, delta: d })
            },
          },
          controller.signal,
        )
        lastFinishReason = result.finishReason

        const wantsTools = result.finishReason === 'tool_calls' && result.toolCalls.length > 0
        if (wantsTools && rounds < MAX_TOOL_ROUNDS) {
          apiMessages.push({
            role: 'assistant',
            content: roundContent,
            tool_calls: result.toolCalls.map((tc) => ({
              id: tc.id || randomUUID(),
              type: 'function' as const,
              function: { name: tc.name, arguments: tc.arguments || '{}' },
            })),
          })
          for (const tc of result.toolCalls) {
            const activity = await this.executeToolCall(tc, toolCtx)
            toolActivities.push(activity)
            this.ctx.emit({ type: 'tool', chatId, messageId: assistantId, tool: activity })
            apiMessages.push({ role: 'tool', tool_call_id: tc.id, content: activity.result })
          }
          rounds++
          if (full && !full.endsWith('\n')) {
            full += '\n\n'
            this.ctx.emit({ type: 'chunk', chatId, messageId: assistantId, delta: '\n\n' })
          }
          continue
        }
        if (wantsTools) full += '\n\n_(araç çağrısı sınırına ulaşıldı)_'
        break
      }

      // Boş yanıt kaydetme: düşünen modeller token sınırını düşünme aşamasında
      // tüketirse içerik hiç gelmez. Kullanıcıya boş balon yerine nedenini söyle.
      if (!full.trim()) {
        if (reasoning.trim() && lastFinishReason === 'length') {
          throw new ProviderError(
            'Model yanıt yazmadan token sınırına ulaştı (düşünme aşaması). Ayarlar > Genel bölümünde "Maks. yanıt tokeni" değerini artırın (ör. 8192) veya düşünmeyen bir model seçin.',
          )
        }
        if (reasoning.trim()) {
          throw new ProviderError(
            'Model yanıt yazmadan düşünme aşamasında bitti. Yeniden deneyin veya düşünmeyen bir model seçin.',
          )
        }
        throw new ProviderError(
          'Model boş yanıt döndürdü. Yeniden deneyin veya Ayarlar > API bölümünden farklı bir model seçin.',
        )
      }

      this.ctx.store.messages.updateContent(
        assistantId,
        full,
        toolActivities.length > 0 ? toolActivities : null,
      )
      this.ctx.store.chats.touch(chatId)
      this.ctx.emit({ type: 'done', chatId, messageId: assistantId, content: full })
      await this.maybeGenerateTitle(chatId)
    } catch (err) {
      if (isAbortError(err)) {
        this.ctx.store.messages.updateContent(
          assistantId,
          full,
          toolActivities.length > 0 ? toolActivities : null,
        )
        this.ctx.emit({ type: 'stopped', chatId, messageId: assistantId, content: full })
      } else {
        const msg = describeProviderError(err)
        console.error('[chat] hata:', err)
        this.ctx.store.messages.setError(assistantId, msg)
        this.ctx.emit({ type: 'error', chatId, messageId: assistantId, error: msg })
      }
    } finally {
      this.controllers.delete(chatId)
    }
  }

  private async executeToolCall(tc: ApiToolCallReq, toolCtx: ToolContext): Promise<ToolActivity> {
    let args: any = {}
    try {
      args = tc.arguments ? JSON.parse(tc.arguments) : {}
    } catch {
      args = {}
    }
    const mk = (result: string, ok: boolean): ToolActivity => ({
      name: tc.name,
      args: tc.arguments || '{}',
      result,
      ok,
    })

    if (tc.name === MEMORY_TOOL_NAME) {
      try {
        const icerik = String(args?.icerik ?? '').trim()
        if (!icerik) return mk('Boş bellek içeriği reddedildi.', false)
        const mem = this.ctx.store.memories.add(icerik, toolCtx.chatId, 'pending')
        this.ctx.emit({ type: 'memory-proposal', chatId: toolCtx.chatId, memory: mem })
        return mk('Bellek önerisi kullanıcı onayına sunuldu. Onaylanırsa kalıcı belleğe kaydedilecek.', true)
      } catch (e: any) {
        return mk('Bellek önerisi oluşturulamadı: ' + (e?.message ?? String(e)), false)
      }
    }

    const def = this.ctx.tools.get(tc.name)
    if (!def) return mk(`Bilinmeyen araç: ${tc.name}`, false)
    try {
      const out = await def.execute(args, toolCtx)
      return mk(typeof out === 'string' ? out : JSON.stringify(out), true)
    } catch (e: any) {
      return mk('Araç hatası: ' + (e?.message ?? String(e)), false)
    }
  }

  private async maybeGenerateTitle(chatId: string): Promise<void> {
    try {
      const chat = this.ctx.store.chats.get(chatId)
      if (!chat || chat.title !== DEFAULT_TITLE) return
      const firstUser = this.ctx.store.messages.listByChat(chatId).find((m) => m.role === 'user')
      if (!firstUser) return
      const seed = firstUser.content.slice(0, 500)

      let title = ''
      const apiKey = this.ctx.settings.apiKey()
      if (apiKey) {
        const s = this.ctx.settings.info()
        try {
          const provider = getProvider('openai-compat')
          const raw = await provider.complete(
            {
              baseUrl: s.baseUrl,
              apiKey,
              model: s.model,
              temperature: 0.3,
              maxTokens: 32,
            },
            [
              {
                role: 'user',
                content: `Aşağıdaki kullanıcı mesajına göre sohbet için kısa bir başlık üret. En fazla 6 kelime, tırnak işareti ve nokta kullanma, sadece başlığı yaz:\n\n"""${seed}"""`,
              },
            ],
            AbortSignal.timeout(20000),
          )
          title = stripThinkBlocks(raw)
            .split('\n')[0]
            .replace(/^["'«»\s]+|["'»«\s]+$/g, '')
            .slice(0, 60)
            .trim()
        } catch {
          title = ''
        }
      }
      if (!title) {
        title = firstUser.content.trim().split('\n')[0].slice(0, 42).trim() || DEFAULT_TITLE
      }
      if (title && title !== chat.title) {
        this.ctx.store.chats.rename(chatId, title)
        this.ctx.emit({ type: 'title', chatId, title })
      }
    } catch (err) {
      console.error('[title] başlık üretilemedi:', err)
    }
  }
}
