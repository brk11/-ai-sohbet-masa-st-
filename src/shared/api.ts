import type {
  ApiTestResult,
  AppSettings,
  Attachment,
  ChatMeta,
  ChatEvent,
  FileOpResult,
  Folder,
  MemoryItem,
  Message,
  SearchHit,
  SendMessageResult,
  SettingsInfo,
  Template,
  UiAction,
} from './types'

/**
 * Preload (contextBridge) üzerinden arayüze açılan tüm API.
 * Kanal adları main tarafındaki ipc.ts ile eşleşir.
 */
export interface RendererApi {
  // Ayarlar
  getSettings(): Promise<SettingsInfo>
  saveSettings(patch: Partial<AppSettings>): Promise<SettingsInfo>
  setApiKey(key: string): Promise<ApiTestResult>
  clearApiKey(): Promise<SettingsInfo>
  testConnection(): Promise<ApiTestResult>

  // Sohbetler
  listChats(): Promise<ChatMeta[]>
  createChat(folderId?: string | null): Promise<ChatMeta>
  getChat(id: string): Promise<{ chat: ChatMeta; messages: Message[] }>
  renameChat(id: string, title: string): Promise<void>
  deleteChat(id: string): Promise<void>
  pinChat(id: string, pinned: boolean): Promise<void>
  setChatFolder(id: string, folderId: string | null): Promise<void>
  exportChat(id: string, format: 'md' | 'json'): Promise<FileOpResult>
  importChats(): Promise<FileOpResult>

  // Klasörler
  listFolders(): Promise<Folder[]>
  createFolder(name: string): Promise<Folder>
  updateFolder(id: string, patch: { name?: string; systemPrompt?: string | null }): Promise<void>
  deleteFolder(id: string): Promise<void>

  // Mesajlar / akış
  sendMessage(chatId: string, content: string, attachments: Attachment[]): Promise<SendMessageResult>
  stopStreaming(chatId: string): Promise<void>
  regenerate(chatId: string): Promise<{ assistantId: string }>
  editAndResend(chatId: string, messageId: string, content: string): Promise<{ assistantId: string }>
  deleteMessage(messageId: string): Promise<void>

  // Dosyalar
  extractFile(path: string): Promise<Attachment>
  ingestFileData(payload: {
    name: string
    mime: string
    size: number
    dataUrl?: string
    text?: string
  }): Promise<Attachment>
  pathForFile(file: File): string | null

  // Bellek
  listMemories(q?: string): Promise<MemoryItem[]>
  addMemory(content: string): Promise<MemoryItem>
  updateMemory(id: string, content: string): Promise<void>
  deleteMemory(id: string): Promise<void>
  approveMemory(id: string): Promise<MemoryItem>
  clearMemories(): Promise<void>

  // Şablonlar
  listTemplates(): Promise<Template[]>
  addTemplate(title: string, content: string): Promise<Template>
  updateTemplate(id: string, patch: { title?: string; content?: string }): Promise<void>
  deleteTemplate(id: string): Promise<void>

  // Arama / sistem
  searchAll(q: string): Promise<SearchHit[]>
  getVersions(): Promise<{ app: string; electron: string; node: string; chrome: string }>

  // Olaylar
  onChatEvent(cb: (e: ChatEvent) => void): () => void
  onUiAction(cb: (a: UiAction) => void): () => void
}
