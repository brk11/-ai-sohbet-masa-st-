export type Role = 'user' | 'assistant' | 'system'

export interface Attachment {
  id: string
  name: string
  mime: string
  kind: 'image' | 'text'
  size: number
  /** Görseller için data URL */
  dataUrl?: string
  /** Metin dosyalarından çıkarılan metin (kısıtlı uzunlukta saklanır) */
  text?: string
  truncated?: boolean
  chunkCount?: number
  /** Yalnızca arayüzde: dosya işlenirken true */
  extracting?: boolean
  error?: string
}

export interface ToolActivity {
  name: string
  args: string
  result: string
  ok: boolean
}

export interface Message {
  id: string
  chatId: string
  role: Role
  content: string
  attachments: Attachment[] | null
  toolCalls: ToolActivity[] | null
  error: string | null
  createdAt: string
  /** Yalnızca arayüzde: düşünen modelin yanıt öncesi düşünme metni (veritabanına yazılmaz) */
  reasoning?: string | null
}

export interface ChatMeta {
  id: string
  title: string
  folderId: string | null
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface Folder {
  id: string
  name: string
  systemPrompt: string | null
  createdAt: string
}

export type MemoryStatus = 'approved' | 'pending'

export interface MemoryItem {
  id: string
  content: string
  status: MemoryStatus
  sourceChatId: string | null
  createdAt: string
  updatedAt: string
}

export interface Template {
  id: string
  title: string
  content: string
  createdAt: string
}

export interface AppSettings {
  baseUrl: string
  model: string
  temperature: number
  maxTokens: number
  systemPrompt: string
  theme: 'dark' | 'light'
  fontSize: number
  visionEnabled: boolean
  memoryEnabled: boolean
  toolsEnabled: boolean
  minimizeToTray: boolean
}

export interface SettingsInfo extends AppSettings {
  apiKeySet: boolean
  encryptionAvailable: boolean
}

export interface SearchHit {
  chatId: string
  chatTitle: string
  messageId: string
  role: Role
  excerpt: string
  createdAt: string
}

export type ChatEventType =
  | 'started'
  | 'chunk'
  | 'reasoning'
  | 'done'
  | 'error'
  | 'tool'
  | 'title'
  | 'memory-proposal'
  | 'stopped'

export interface ChatEvent {
  type: ChatEventType
  chatId: string
  messageId?: string
  delta?: string
  content?: string
  tool?: ToolActivity
  error?: string
  title?: string
  memory?: MemoryItem
}

export interface ApiTestResult {
  ok: boolean
  message: string
}

export interface FileOpResult {
  ok: boolean
  path?: string
  canceled?: boolean
  message?: string
  count?: number
}

export interface SendMessageResult {
  userMessage: Message
  assistantId: string
}

export type UiActionType = 'new-chat' | 'open-settings' | 'open-memory'

export interface UiAction {
  type: UiActionType
}
