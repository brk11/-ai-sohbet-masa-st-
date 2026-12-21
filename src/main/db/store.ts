import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import type {
  AppSettings,
  Attachment,
  ChatMeta,
  Folder,
  MemoryItem,
  MemoryStatus,
  Message,
  Role,
  SearchHit,
  Template,
  ToolActivity,
} from '../../shared/types'
import { DEFAULT_SETTINGS, DEFAULT_TITLE } from '../../shared/constants'

function nowIso(): string {
  return new Date().toISOString()
}

function safeJson<T>(s: string | null | undefined): T | null {
  if (!s) return null
  try {
    return JSON.parse(s) as T
  } catch {
    return null
  }
}

export interface NewMessageInput {
  id?: string
  chatId: string
  role: Role
  content: string
  attachments?: Attachment[] | null
  toolCalls?: ToolActivity[] | null
  error?: string | null
}

export class Store {
  constructor(private db: Database.Database) {}

  close(): void {
    try {
      this.db.close()
    } catch {
      /* yoksay */
    }
  }

  // ---------- FTS yardımcıları ----------

  private ftsUpsert(id: string, chatId: string, role: string, createdAt: string, content: string): void {
    this.db.prepare('DELETE FROM messages_fts WHERE message_id = ?').run(id)
    if (content.trim().length > 0) {
      this.db
        .prepare(
          'INSERT INTO messages_fts (content, chat_id, message_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(content, chatId, id, role, createdAt)
    }
  }

  private ftsDeleteByMessageIds(ids: string[]): void {
    const del = this.db.prepare('DELETE FROM messages_fts WHERE message_id = ?')
    for (const id of ids) del.run(id)
  }

  private ftsDeleteByChatId(chatId: string): void {
    this.db.prepare('DELETE FROM messages_fts WHERE chat_id = ?').run(chatId)
  }

  // ---------- Sohbetler ----------

  private mapChat(r: any): ChatMeta {
    return {
      id: r.id,
      title: r.title,
      folderId: r.folder_id ?? null,
      pinned: !!r.pinned,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  chats = {
    list: (): ChatMeta[] =>
      (this.db
        .prepare(
          `SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.chat_id = c.id) AS message_count
           FROM chats c ORDER BY c.updated_at DESC`,
        )
        .all() as any[]).map((r) => this.mapChat(r)),

    get: (id: string): ChatMeta | null => {
      const r = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as any
      return r ? this.mapChat(r) : null
    },

    create: (folderId: string | null): ChatMeta => {
      const id = randomUUID()
      const t = nowIso()
      this.db
        .prepare('INSERT INTO chats (id, title, folder_id, pinned, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)')
        .run(id, DEFAULT_TITLE, folderId, t, t)
      return this.chats.get(id)!
    },

    rename: (id: string, title: string): void => {
      this.db.prepare('UPDATE chats SET title = ?, updated_at = ? WHERE id = ?').run(title, nowIso(), id)
    },

    deleteChat: (id: string): void => {
      this.ftsDeleteByChatId(id)
      this.db.prepare('DELETE FROM messages WHERE chat_id = ?').run(id)
      this.db.prepare('DELETE FROM chats WHERE id = ?').run(id)
    },

    pin: (id: string, pinned: boolean): void => {
      this.db.prepare('UPDATE chats SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id)
    },

    setFolder: (id: string, folderId: string | null): void => {
      this.db.prepare('UPDATE chats SET folder_id = ? WHERE id = ?').run(folderId, id)
    },

    touch: (id: string): void => {
      this.db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(nowIso(), id)
    },
  }

  // ---------- Mesajlar ----------

  private mapMessage(r: any): Message {
    return {
      id: r.id,
      chatId: r.chat_id,
      role: r.role,
      content: r.content,
      attachments: safeJson<Attachment[]>(r.attachments),
      toolCalls: safeJson<ToolActivity[]>(r.tool_calls),
      error: r.error ?? null,
      createdAt: r.created_at,
    }
  }

  messages = {
    listByChat: (chatId: string): Message[] =>
      (this.db
        .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY rowid ASC')
        .all(chatId) as any[]).map((r) => this.mapMessage(r)),

    get: (id: string): Message | null => {
      const r = this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as any
      return r ? this.mapMessage(r) : null
    },

    insert: (input: NewMessageInput): Message => {
      const id = input.id ?? randomUUID()
      const createdAt = nowIso()
      const attachments = input.attachments
        ? JSON.stringify(input.attachments.map(({ extracting, ...rest }) => rest))
        : null
      const toolCalls = input.toolCalls ? JSON.stringify(input.toolCalls) : null
      this.db
        .prepare(
          `INSERT INTO messages (id, chat_id, role, content, attachments, tool_calls, error, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, input.chatId, input.role, input.content, attachments, toolCalls, input.error ?? null, createdAt)
      this.ftsUpsert(id, input.chatId, input.role, createdAt, input.content)
      return this.messages.get(id)!
    },

    updateContent: (id: string, content: string, toolCalls?: ToolActivity[] | null): void => {
      const r = this.db.prepare('SELECT id, chat_id, role, created_at FROM messages WHERE id = ?').get(id) as any
      if (!r) return
      if (toolCalls !== undefined) {
        this.db
          .prepare('UPDATE messages SET content = ?, tool_calls = ? WHERE id = ?')
          .run(content, toolCalls ? JSON.stringify(toolCalls) : null, id)
      } else {
        this.db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(content, id)
      }
      this.ftsUpsert(id, r.chat_id, r.role, r.created_at, content)
    },

    setError: (id: string, error: string): void => {
      this.db.prepare('UPDATE messages SET error = ? WHERE id = ?').run(error, id)
    },

    deleteMessage: (id: string): void => {
      this.ftsDeleteByMessageIds([id])
      this.db.prepare('DELETE FROM messages WHERE id = ?').run(id)
    },

    deleteAfter: (chatId: string, messageId: string): void => {
      const rows = this.db
        .prepare(
          `SELECT id FROM messages WHERE chat_id = ? AND rowid > (SELECT rowid FROM messages WHERE id = ?)`,
        )
        .all(chatId, messageId) as any[]
      this.ftsDeleteByMessageIds(rows.map((r) => r.id))
      this.db
        .prepare(
          `DELETE FROM messages WHERE chat_id = ? AND rowid > (SELECT rowid FROM messages WHERE id = ?)`,
        )
        .run(chatId, messageId)
    },

    lastByRole: (chatId: string, role: Role): Message | null => {
      const r = this.db
        .prepare('SELECT * FROM messages WHERE chat_id = ? AND role = ? ORDER BY rowid DESC LIMIT 1')
        .get(chatId, role) as any
      return r ? this.mapMessage(r) : null
    },
  }

  // ---------- Klasörler ----------

  private mapFolder(r: any): Folder {
    return { id: r.id, name: r.name, systemPrompt: r.system_prompt ?? null, createdAt: r.created_at }
  }

  folders = {
    list: (): Folder[] =>
      (this.db.prepare('SELECT * FROM folders ORDER BY created_at ASC').all() as any[]).map((r) =>
        this.mapFolder(r),
      ),

    get: (id: string): Folder | null => {
      const r = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as any
      return r ? this.mapFolder(r) : null
    },

    create: (name: string): Folder => {
      const id = randomUUID()
      const t = nowIso()
      this.db
        .prepare('INSERT INTO folders (id, name, system_prompt, created_at) VALUES (?, ?, NULL, ?)')
        .run(id, name, t)
      return this.folders.get(id)!
    },

    update: (id: string, patch: { name?: string; systemPrompt?: string | null }): void => {
      const cur = this.folders.get(id)
      if (!cur) return
      const name = patch.name !== undefined ? patch.name : cur.name
      const prompt = patch.systemPrompt !== undefined ? patch.systemPrompt : cur.systemPrompt
      this.db.prepare('UPDATE folders SET name = ?, system_prompt = ? WHERE id = ?').run(name, prompt, id)
    },

    delete: (id: string): void => {
      this.db.prepare('UPDATE chats SET folder_id = NULL WHERE folder_id = ?').run(id)
      this.db.prepare('DELETE FROM folders WHERE id = ?').run(id)
    },
  }

  // ---------- Bellek ----------

  private mapMemory(r: any): MemoryItem {
    return {
      id: r.id,
      content: r.content,
      status: r.status as MemoryStatus,
      sourceChatId: r.source_chat_id ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  memories = {
    list: (q?: string): MemoryItem[] => {
      if (q && q.trim()) {
        const like = `%${q.trim()}%`
        return (this.db
          .prepare('SELECT * FROM memories WHERE content LIKE ? ORDER BY updated_at DESC')
          .all(like) as any[]).map((r) => this.mapMemory(r))
      }
      return (this.db.prepare('SELECT * FROM memories ORDER BY updated_at DESC').all() as any[]).map((r) =>
        this.mapMemory(r),
      )
    },

    listApproved: (): MemoryItem[] =>
      (this.db
        .prepare("SELECT * FROM memories WHERE status = 'approved' ORDER BY updated_at DESC LIMIT 200")
        .all() as any[]).map((r) => this.mapMemory(r)),

    add: (content: string, sourceChatId: string | null, status: MemoryStatus): MemoryItem => {
      const c = content.trim()
      if (!c) throw new Error('Bellek içeriği boş olamaz.')
      const id = randomUUID()
      const t = nowIso()
      this.db
        .prepare(
          'INSERT INTO memories (id, content, status, source_chat_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(id, c, status, sourceChatId, t, t)
      return this.memories.list().find((m) => m.id === id)!
    },

    update: (id: string, content: string): void => {
      const c = content.trim()
      if (!c) throw new Error('Bellek içeriği boş olamaz.')
      this.db.prepare('UPDATE memories SET content = ?, updated_at = ? WHERE id = ?').run(c, nowIso(), id)
    },

    delete: (id: string): void => {
      this.db.prepare('DELETE FROM memories WHERE id = ?').run(id)
    },

    setStatus: (id: string, status: MemoryStatus): MemoryItem => {
      this.db.prepare('UPDATE memories SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), id)
      return this.memories.list().find((m) => m.id === id)!
    },

    clear: (): void => {
      this.db.prepare('DELETE FROM memories').run()
    },
  }

  // ---------- Şablonlar ----------

  templates = {
    list: (): Template[] =>
      (this.db.prepare('SELECT * FROM templates ORDER BY created_at ASC').all() as any[]).map((r) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        createdAt: r.created_at,
      })),

    add: (title: string, content: string): Template => {
      const t = title.trim()
      const c = content.trim()
      if (!t || !c) throw new Error('Şablon başlığı ve içeriği boş olamaz.')
      const id = randomUUID()
      this.db
        .prepare('INSERT INTO templates (id, title, content, created_at) VALUES (?, ?, ?, ?)')
        .run(id, t, c, nowIso())
      return { id, title: t, content: c, createdAt: nowIso() }
    },

    update: (id: string, patch: { title?: string; content?: string }): void => {
      const cur = this.templates.list().find((t) => t.id === id)
      if (!cur) return
      this.db
        .prepare('UPDATE templates SET title = ?, content = ? WHERE id = ?')
        .run(patch.title ?? cur.title, patch.content ?? cur.content, id)
    },

    delete: (id: string): void => {
      this.db.prepare('DELETE FROM templates WHERE id = ?').run(id)
    },
  }

  // ---------- Ayarlar ----------

  private getJson<T>(key: string): T | null {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as any
    if (!r) return null
    return safeJson<T>(r.value)
  }

  private setJson(key: string, value: unknown): void {
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value))
  }

  settings = {
    getApp: (): AppSettings => {
      const stored = this.getJson<Partial<AppSettings>>('app') ?? {}
      // Eski varsayılan model kayıtlıysa yeni varsayılan modele geçir
      if (stored.model === 'nvidia/llama-3.3-nemotron-super-49b-v1') {
        stored.model = DEFAULT_SETTINGS.model
      }
      return { ...DEFAULT_SETTINGS, ...stored } as AppSettings
    },

    saveApp: (patch: Partial<AppSettings>): AppSettings => {
      const next: AppSettings = { ...this.settings.getApp(), ...patch }
      next.temperature = Math.min(2, Math.max(0, Number(next.temperature) || 0))
      next.maxTokens = Math.min(32768, Math.max(64, Math.round(Number(next.maxTokens) || 2048)))
      next.fontSize = Math.min(22, Math.max(12, Math.round(Number(next.fontSize) || 14)))
      if (!next.baseUrl || typeof next.baseUrl !== 'string') next.baseUrl = DEFAULT_SETTINGS.baseUrl
      if (!next.model || typeof next.model !== 'string') next.model = DEFAULT_SETTINGS.model
      if (next.theme !== 'light' && next.theme !== 'dark') next.theme = 'dark'
      this.setJson('app', next)
      return next
    },

    getWindowBounds: (): { x?: number; y?: number; width: number; height: number; isMaximized?: boolean } | null =>
      this.getJson('windowBounds'),

    setWindowBounds: (b: unknown): void => this.setJson('windowBounds', b),
  }

  // ---------- Arama ----------

  search = {
    all: (q: string): SearchHit[] => {
      const query = q.trim()
      if (!query) return []
      const hits: SearchHit[] = []

      // Başlık eşleşmeleri
      const titleRows = this.db
        .prepare('SELECT id, title, updated_at FROM chats WHERE title LIKE ? ORDER BY updated_at DESC LIMIT 8')
        .all(`%${query}%`) as any[]
      for (const r of titleRows) {
        hits.push({
          chatId: r.id,
          chatTitle: r.title,
          messageId: '',
          role: 'system',
          excerpt: r.title,
          createdAt: r.updated_at,
        })
      }

      // FTS5 tam metin arama
      try {
        const match = query
          .split(/\s+/)
          .map((t) => `"${t.replace(/"/g, '')}"`)
          .filter((t) => t.length > 2)
          .join(' AND ')
        if (match) {
          const rows = this.db
            .prepare(
              `SELECT f.chat_id AS chatId, f.message_id AS messageId, f.role, f.created_at,
                      snippet(messages_fts, 0, '', '', ' … ', 20) AS excerpt, c.title AS chatTitle
               FROM messages_fts f JOIN chats c ON c.id = f.chat_id
               WHERE messages_fts MATCH ? ORDER BY rank LIMIT 60`,
            )
            .all(match) as any[]
          for (const r of rows) {
            hits.push({
              chatId: r.chatId,
              chatTitle: r.chatTitle,
              messageId: r.messageId,
              role: r.role,
              excerpt: r.excerpt ?? '',
              createdAt: r.created_at,
            })
          }
        }
      } catch {
        /* FTS sözdizimi hatası → LIKE yedeğine düş */
      }

      // FTS sonuç yoksa LIKE yedeği
      if (!hits.some((h) => h.messageId !== '')) {
        const lower = query.toLocaleLowerCase('tr')
        const rows = this.db
          .prepare(
            `SELECT m.id, m.chat_id, m.role, m.created_at, c.title AS chatTitle, m.content
             FROM messages m JOIN chats c ON c.id = m.chat_id
             WHERE INSTR(LOWER(m.content), ?) > 0 ORDER BY m.rowid DESC LIMIT 40`,
          )
          .all(lower) as any[]
        for (const r of rows) {
          const pos = (r.content as string).toLocaleLowerCase('tr').indexOf(lower)
          const start = Math.max(0, pos - 60)
          const excerpt = (pos >= 0 ? (start > 0 ? '…' : '') + (r.content as string).slice(start, start + 200) : '')
          hits.push({
            chatId: r.chat_id,
            chatTitle: r.chatTitle,
            messageId: r.id,
            role: r.role,
            excerpt,
            createdAt: r.created_at,
          })
        }
      }

      return hits.slice(0, 80)
    },
  }
}
