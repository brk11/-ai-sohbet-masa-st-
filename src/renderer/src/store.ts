import { create } from 'zustand'
import { randomUUID } from './lib/uuid'
import type {
  Attachment,
  ChatEvent,
  ChatMeta,
  Folder,
  Message,
  SettingsInfo,
  Template,
} from '../../shared/types'
import { DEFAULT_TITLE } from '../../shared/constants'

export interface Toast {
  id: string
  kind: 'info' | 'success' | 'error'
  text: string
}

export interface Proposal {
  id: string
  content: string
}

export interface ConfirmState {
  title: string
  message: string
  confirmText?: string
  danger?: boolean
  onConfirm: () => void
}

interface AppStore {
  ready: boolean
  settings: SettingsInfo | null
  chats: ChatMeta[]
  folders: Folder[]
  templates: Template[]
  currentChatId: string | null
  messages: Message[]
  streaming: boolean
  backgroundStreams: string[]
  toasts: Toast[]
  proposals: Proposal[]
  searchOpen: boolean
  settingsOpen: boolean
  memoryOpen: boolean
  confirmState: ConfirmState | null
  highlightMessageId: string | null
  pendingAttachments: Attachment[]
  sidebarQuery: string
  pasteHandler: ((e: ClipboardEvent) => void) | null

  init(): Promise<void>
  applySettings(s: SettingsInfo): void
  refreshChats(): Promise<void>
  refreshFolders(): Promise<void>
  refreshTemplates(): Promise<void>

  openChat(id: string, focusMessageId?: string): Promise<void>
  newChat(folderId?: string | null): Promise<void>
  renameChat(id: string, title: string): Promise<void>
  deleteChat(id: string): Promise<void>
  pinChat(id: string, pinned: boolean): Promise<void>
  moveChat(id: string, folderId: string | null): Promise<void>

  createFolder(name: string): Promise<void>
  updateFolder(id: string, patch: { name?: string; systemPrompt?: string | null }): Promise<void>
  deleteFolder(id: string): Promise<void>

  send(text: string, attachments: Attachment[]): Promise<void>
  stop(): Promise<void>
  regenerate(): Promise<void>
  editResend(messageId: string, content: string): Promise<void>
  deleteMessage(id: string): Promise<void>

  addFiles(files: File[]): Promise<void>
  removePendingAttachment(id: string): void

  exportChat(id: string, format: 'md' | 'json'): Promise<void>
  importChats(): Promise<void>

  handleChatEvent(e: ChatEvent): void
  saveSettings(patch: Partial<SettingsInfo>): Promise<void>
  setApiKey(key: string): Promise<boolean>
  clearApiKey(): Promise<void>

  toast(kind: Toast['kind'], text: string): void
  dismissToast(id: string): void
  confirm(state: ConfirmState): void
  closeConfirm(): void
  approveProposal(id: string): Promise<void>
  rejectProposal(id: string): Promise<void>
  setSearchOpen(v: boolean): void
  setSettingsOpen(v: boolean): void
  setMemoryOpen(v: boolean): void
  setHighlight(id: string | null): void
  setSidebarQuery(q: string): void
  setPasteHandler(h: ((e: ClipboardEvent) => void) | null): void
}

let toastTimers = new Map<string, ReturnType<typeof setTimeout>>()

function placeholderAssistant(id: string, chatId: string): Message {
  return {
    id,
    chatId,
    role: 'assistant',
    content: '',
    attachments: null,
    toolCalls: null,
    error: null,
    createdAt: new Date().toISOString(),
    reasoning: null,
  }
}

export const useApp = create<AppStore>()((set, get) => ({
  ready: false,
  settings: null,
  chats: [],
  folders: [],
  templates: [],
  currentChatId: null,
  messages: [],
  streaming: false,
  backgroundStreams: [],
  toasts: [],
  proposals: [],
  searchOpen: false,
  settingsOpen: false,
  memoryOpen: false,
  confirmState: null,
  highlightMessageId: null,
  pendingAttachments: [],
  sidebarQuery: '',
  pasteHandler: null,

  async init() {
    try {
      const [settings, chats, folders, templates] = await Promise.all([
        window.api.getSettings(),
        window.api.listChats(),
        window.api.listFolders(),
        window.api.listTemplates(),
      ])
      get().applySettings(settings)
      set({ settings, chats, folders, templates, ready: true })
    } catch (err: any) {
      get().toast('error', 'Başlangıç yüklemesi başarısız: ' + (err?.message ?? err))
      set({ ready: true })
    }
  },

  applySettings(s) {
    document.documentElement.classList.toggle('dark', s.theme === 'dark')
    document.documentElement.style.setProperty('--chat-fs', `${s.fontSize}px`)
  },

  async refreshChats() {
    try {
      set({ chats: await window.api.listChats() })
    } catch {
      /* yoksay */
    }
  },

  async refreshFolders() {
    try {
      set({ folders: await window.api.listFolders() })
    } catch {
      /* yoksay */
    }
  },

  async refreshTemplates() {
    try {
      set({ templates: await window.api.listTemplates() })
    } catch {
      /* yoksay */
    }
  },

  async openChat(id, focusMessageId) {
    try {
      const { chat, messages } = await window.api.getChat(id)
      set((s) => ({
        currentChatId: id,
        messages,
        streaming: s.backgroundStreams.includes(id),
        highlightMessageId: focusMessageId ?? null,
      }))
      void chat
    } catch (err: any) {
      get().toast('error', 'Sohbet açılamadı: ' + (err?.message ?? err))
    }
  },

  async newChat(folderId) {
    try {
      const chat = await window.api.createChat(folderId ?? null)
      set((s) => ({ chats: [chat, ...s.chats], currentChatId: chat.id, messages: [], streaming: false }))
    } catch (err: any) {
      get().toast('error', 'Sohbet oluşturulamadı: ' + (err?.message ?? err))
    }
  },

  async renameChat(id, title) {
    try {
      await window.api.renameChat(id, title)
      set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, title } : c)) }))
    } catch (err: any) {
      get().toast('error', 'Yeniden adlandırılamadı: ' + (err?.message ?? err))
    }
  },

  async deleteChat(id) {
    try {
      await window.api.deleteChat(id)
      set((s) => {
        const isCurrent = s.currentChatId === id
        return {
          chats: s.chats.filter((c) => c.id !== id),
          currentChatId: isCurrent ? null : s.currentChatId,
          messages: isCurrent ? [] : s.messages,
        }
      })
      get().toast('success', 'Sohbet silindi.')
    } catch (err: any) {
      get().toast('error', 'Sohbet silinemedi: ' + (err?.message ?? err))
    }
  },

  async pinChat(id, pinned) {
    try {
      await window.api.pinChat(id, pinned)
      set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, pinned } : c)) }))
    } catch (err: any) {
      get().toast('error', 'İşlem başarısız: ' + (err?.message ?? err))
    }
  },

  async moveChat(id, folderId) {
    try {
      await window.api.setChatFolder(id, folderId)
      set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, folderId } : c)) }))
    } catch (err: any) {
      get().toast('error', 'Taşıma başarısız: ' + (err?.message ?? err))
    }
  },

  async createFolder(name) {
    try {
      const f = await window.api.createFolder(name)
      set((s) => ({ folders: [...s.folders, f] }))
    } catch (err: any) {
      get().toast('error', 'Klasör oluşturulamadı: ' + (err?.message ?? err))
    }
  },

  async updateFolder(id, patch) {
    try {
      await window.api.updateFolder(id, patch)
      await get().refreshFolders()
    } catch (err: any) {
      get().toast('error', 'Klasör güncellenemedi: ' + (err?.message ?? err))
    }
  },

  async deleteFolder(id) {
    try {
      await window.api.deleteFolder(id)
      set((s) => ({ chats: s.chats.map((c) => (c.folderId === id ? { ...c, folderId: null } : c)) }))
      await get().refreshFolders()
      get().toast('success', 'Klasör silindi; sohbetler ana listeye taşındı.')
    } catch (err: any) {
      get().toast('error', 'Klasör silinemedi: ' + (err?.message ?? err))
    }
  },

  async send(text, attachments) {
    const s = get()
    if (s.pendingAttachments.some((a) => a.extracting)) {
      s.toast('info', 'Dosyalar hâlâ işleniyor, birkaç saniye bekleyin.')
      return
    }
    let chatId = s.currentChatId
    try {
      if (!chatId) {
        const chat = await window.api.createChat()
        chatId = chat.id
        set((st) => ({ chats: [chat, ...st.chats], currentChatId: chatId }))
      }
      const { userMessage, assistantId } = await window.api.sendMessage(chatId, text, attachments)
      set((st) => {
        // 'started' olayı IPC yanıtından önce gelebilir. Bu durumda asistan balonu
        // zaten eklenmiştir; ikinci kez eklemek boş çift balon oluşturur.
        const idx = st.messages.findIndex((m) => m.id === assistantId)
        let messages: Message[]
        if (idx >= 0) {
          messages = [...st.messages]
          messages.splice(idx, 0, userMessage)
        } else {
          messages = [...st.messages, userMessage, placeholderAssistant(assistantId, chatId!)]
        }
        return { messages, pendingAttachments: [], streaming: true }
      })
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Mesaj gönderilemedi.')
    }
  },

  async stop() {
    const id = get().currentChatId
    if (!id) return
    try {
      await window.api.stopStreaming(id)
    } catch {
      /* yoksay */
    }
  },

  async regenerate() {
    const id = get().currentChatId
    if (!id || get().streaming) return
    try {
      await window.api.regenerate(id)
      await get().openChat(id)
      set({ streaming: true })
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Yeniden oluşturma başarısız.')
    }
  },

  async editResend(messageId, content) {
    const chatId = get().currentChatId
    if (!chatId || get().streaming) return
    try {
      await window.api.editAndResend(chatId, messageId, content)
      await get().openChat(chatId)
      set({ streaming: true })
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Mesaj güncellenemedi.')
    }
  },

  async deleteMessage(id) {
    try {
      await window.api.deleteMessage(id)
      set((s) => ({ messages: s.messages.filter((m) => m.id !== id) }))
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Mesaj silinemedi.')
    }
  },

  async addFiles(files) {
    const s = get()
    for (const f of files) {
      const tempId = randomUUID()
      const isImage = (f.type || '').startsWith('image/')
      const temp: Attachment = {
        id: tempId,
        name: f.name || 'pano-içeriği',
        mime: f.type || 'application/octet-stream',
        kind: isImage ? 'image' : 'text',
        size: f.size,
        extracting: true,
      }
      set((st) => ({ pendingAttachments: [...st.pendingAttachments, temp] }))
      try {
        let att: Attachment
        const path = window.api.pathForFile(f)
        if (path) {
          att = await window.api.extractFile(path)
        } else if (isImage) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader()
            r.onload = () => resolve(String(r.result))
            r.onerror = () => reject(new Error('Görsel okunamadı.'))
            r.readAsDataURL(f)
          })
          att = await window.api.ingestFileData({
            name: f.name || 'gorsel.png',
            mime: f.type || 'image/png',
            size: f.size,
            dataUrl,
          })
        } else if ((f.type || '').startsWith('text/') || /\.(txt|md|csv|json|log)$/i.test(f.name || '')) {
          const text = await f.text()
          att = await window.api.ingestFileData({
            name: f.name || 'pano-metni.txt',
            mime: f.type || 'text/plain',
            size: f.size,
            text,
          })
        } else {
          throw new Error(
            'Desteklenmeyen dosya türü. Desteklenenler: txt, md, pdf, docx, csv, json, kod dosyaları ve resimler.',
          )
        }
        set((st) => ({
          pendingAttachments: st.pendingAttachments.map((a) => (a.id === tempId ? att : a)),
        }))
        if (att.kind === 'image' && get().settings && !get().settings!.visionEnabled) {
          get().toast(
            'info',
            'Seçili model görsel desteklemiyor olarak işaretli. Ayarlar > Genel bölümünden "Görsel destekli model" seçeneğini açabilirsiniz.',
          )
        }
      } catch (err: any) {
        set((st) => ({ pendingAttachments: st.pendingAttachments.filter((a) => a.id !== tempId) }))
        get().toast('error', (f.name ? `${f.name}: ` : '') + (err?.message ?? 'Dosya eklenemedi.'))
      }
    }
  },

  removePendingAttachment(id) {
    set((s) => ({ pendingAttachments: s.pendingAttachments.filter((a) => a.id !== id) }))
  },

  async exportChat(id, format) {
    try {
      const res = await window.api.exportChat(id, format)
      if (res.canceled) return
      if (res.ok && res.path) get().toast('success', 'Dışa aktarıldı: ' + res.path)
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Dışa aktarma başarısız.')
    }
  },

  async importChats() {
    try {
      const res = await window.api.importChats()
      if (res.canceled) return
      if (res.ok) {
        await get().refreshChats()
        get().toast('success', `${res.count} sohbet içe aktarıldı.`)
      }
    } catch (err: any) {
      get().toast('error', err?.message ?? 'İçe aktarma başarısız.')
    }
  },

  handleChatEvent(e) {
    const s = get()
    switch (e.type) {
      case 'started': {
        if (e.chatId === s.currentChatId && !s.messages.some((m) => m.id === e.messageId)) {
          set((st) => ({
            messages: [...st.messages, placeholderAssistant(e.messageId!, e.chatId)],
            streaming: true,
          }))
        } else if (e.chatId !== s.currentChatId) {
          set((st) => ({
            backgroundStreams: st.backgroundStreams.includes(e.chatId)
              ? st.backgroundStreams
              : [...st.backgroundStreams, e.chatId],
          }))
        }
        break
      }
      case 'chunk': {
        if (e.chatId !== s.currentChatId) break
        const delta = e.delta ?? ''
        set((st) => {
          const idx = st.messages.findIndex((m) => m.id === e.messageId)
          if (idx < 0) {
            const ph = placeholderAssistant(e.messageId!, e.chatId)
            ph.content = delta
            return { messages: [...st.messages, ph], streaming: true }
          }
          const messages = [...st.messages]
          messages[idx] = { ...messages[idx], content: messages[idx].content + delta }
          return { messages }
        })
        break
      }
      case 'reasoning': {
        if (e.chatId !== s.currentChatId) break
        const delta = e.delta ?? ''
        set((st) => {
          const idx = st.messages.findIndex((m) => m.id === e.messageId)
          if (idx < 0) {
            const ph = placeholderAssistant(e.messageId!, e.chatId)
            ph.reasoning = delta
            return { messages: [...st.messages, ph], streaming: true }
          }
          const messages = [...st.messages]
          messages[idx] = { ...messages[idx], reasoning: (messages[idx].reasoning ?? '') + delta }
          return { messages }
        })
        break
      }
      case 'done': {
        set((st) => {
          const messages = [...st.messages]
          const idx = messages.findIndex((m) => m.id === e.messageId)
          if (idx >= 0 && typeof e.content === 'string') {
            messages[idx] = { ...messages[idx], content: e.content }
          }
          return {
            messages,
            streaming: e.chatId === st.currentChatId ? false : st.streaming,
            backgroundStreams: st.backgroundStreams.filter((c) => c !== e.chatId),
          }
        })
        void get().refreshChats()
        break
      }
      case 'stopped': {
        set((st) => ({
          streaming: e.chatId === st.currentChatId ? false : st.streaming,
          backgroundStreams: st.backgroundStreams.filter((c) => c !== e.chatId),
        }))
        void get().refreshChats()
        break
      }
      case 'error': {
        set((st) => {
          const messages = [...st.messages]
          const idx = messages.findIndex((m) => m.id === e.messageId)
          if (idx >= 0) messages[idx] = { ...messages[idx], error: e.error ?? 'Bilinmeyen hata' }
          return {
            messages,
            streaming: e.chatId === st.currentChatId ? false : st.streaming,
            backgroundStreams: st.backgroundStreams.filter((c) => c !== e.chatId),
          }
        })
        if (e.chatId !== s.currentChatId) s.toast('error', `Sohbet hatası: ${e.error}`)
        void get().refreshChats()
        break
      }
      case 'tool': {
        if (e.chatId !== s.currentChatId || !e.tool) break
        set((st) => {
          const idx = st.messages.findIndex((m) => m.id === e.messageId)
          if (idx < 0) return {}
          const messages = [...st.messages]
          messages[idx] = {
            ...messages[idx],
            toolCalls: [...(messages[idx].toolCalls ?? []), e.tool!],
          }
          return { messages }
        })
        break
      }
      case 'title': {
        set((st) => ({ chats: st.chats.map((c) => (c.id === e.chatId ? { ...c, title: e.title ?? c.title } : c)) }))
        break
      }
      case 'memory-proposal': {
        if (e.memory) {
          set((st) => ({
            proposals: [...st.proposals, { id: e.memory!.id, content: e.memory!.content }],
          }))
          s.toast('info', 'Model kalıcı bellek önerisi sundu; onayınızı bekliyor.')
        }
        break
      }
    }
  },

  async saveSettings(patch) {
    try {
      const s = await window.api.saveSettings(patch)
      get().applySettings(s)
      set({ settings: s })
    } catch (err: any) {
      get().toast('error', 'Ayarlar kaydedilemedi: ' + (err?.message ?? err))
    }
  },

  async setApiKey(key) {
    try {
      const res = await window.api.setApiKey(key)
      get().toast(res.ok ? 'success' : 'error', res.message)
      const s = await window.api.getSettings()
      set({ settings: s })
      return res.ok
    } catch (err: any) {
      get().toast('error', err?.message ?? 'API anahtarı kaydedilemedi.')
      return false
    }
  },

  async clearApiKey() {
    try {
      const s = await window.api.clearApiKey()
      set({ settings: s })
      get().toast('success', 'API anahtarı silindi.')
    } catch (err: any) {
      get().toast('error', err?.message ?? 'API anahtarı silinemedi.')
    }
  },

  toast(kind, text) {
    const id = randomUUID()
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }))
    const ms = kind === 'error' ? 9000 : 5000
    const t = setTimeout(() => get().dismissToast(id), ms)
    toastTimers.set(id, t)
  },

  dismissToast(id) {
    const t = toastTimers.get(id)
    if (t) {
      clearTimeout(t)
      toastTimers.delete(id)
    }
    set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }))
  },

  confirm(state) {
    set({ confirmState: state })
  },

  closeConfirm() {
    set({ confirmState: null })
  },

  async approveProposal(id) {
    try {
      await window.api.approveMemory(id)
      set((s) => ({ proposals: s.proposals.filter((p) => p.id !== id) }))
      get().toast('success', 'Bilgi kalıcı belleğe eklendi.')
    } catch (err: any) {
      get().toast('error', err?.message ?? 'Onaylama başarısız.')
    }
  },

  async rejectProposal(id) {
    try {
      await window.api.deleteMemory(id)
      set((s) => ({ proposals: s.proposals.filter((p) => p.id !== id) }))
      get().toast('info', 'Bellek önerisi reddedildi.')
    } catch (err: any) {
      get().toast('error', err?.message ?? 'İşlem başarısız.')
    }
  },

  setSearchOpen(v) {
    set({ searchOpen: v })
  },
  setSettingsOpen(v) {
    set({ settingsOpen: v })
  },
  setMemoryOpen(v) {
    set({ memoryOpen: v })
  },
  setHighlight(id) {
    set({ highlightMessageId: id })
  },
  setSidebarQuery(q) {
    set({ sidebarQuery: q })
  },
  setPasteHandler(h) {
    set({ pasteHandler: h })
  },
}))

export { DEFAULT_TITLE }
