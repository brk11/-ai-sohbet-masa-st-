import { dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { AppContext } from '../appContext'
import type { ChatMeta, Message } from '../../shared/types'

export function chatToMarkdown(chat: ChatMeta, messages: Message[]): string {
  const lines: string[] = [`# ${chat.title}`, '', `- Tarih: ${chat.createdAt}`, `- Mesaj sayısı: ${messages.length}`, '', '---', '']
  for (const m of messages) {
    const who = m.role === 'user' ? 'Kullanıcı' : m.role === 'assistant' ? 'Asistan' : 'Sistem'
    lines.push(`## ${who}`, '', m.content || '_(boş)_')
    if (m.attachments?.length) {
      lines.push('', `> Ek dosyalar: ${m.attachments.map((a) => a.name).join(', ')}`)
    }
    lines.push('', '---', '')
  }
  return lines.join('\n')
}

export function chatToJson(chat: ChatMeta, messages: Message[]): string {
  return JSON.stringify(
    {
      app: 'ai-sohbet',
      version: 1,
      exportedAt: new Date().toISOString(),
      chats: [
        {
          title: chat.title,
          createdAt: chat.createdAt,
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
            createdAt: m.createdAt,
            attachments: (m.attachments ?? [])
              .filter((a) => a.kind === 'text')
              .map((a) => ({ name: a.name, text: a.text })),
          })),
        },
      ],
    },
    null,
    2,
  )
}

export interface ImportChat {
  title: string
  createdAt?: string
  messages: Array<{ role: 'user' | 'assistant'; content: string; createdAt?: string; attachments?: Array<{ name: string; text?: string }> }>
}

export function normalizeImport(data: unknown): ImportChat[] {
  let chats: any[] = []
  if (Array.isArray(data)) chats = data
  else if (data && typeof data === 'object') {
    const d = data as any
    if (Array.isArray(d.chats)) chats = d.chats
    else if (Array.isArray(d.messages)) chats = [d]
  }
  const out: ImportChat[] = []
  for (const c of chats) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.messages)) continue
    const msgs = c.messages.filter(
      (m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
    )
    if (msgs.length === 0) continue
    out.push({
      title:
        typeof c.title === 'string' && c.title.trim()
          ? c.title.trim().slice(0, 80)
          : 'İçe Aktarılan Sohbet',
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : undefined,
      messages: msgs.map((m: any) => ({
        role: m.role,
        content: m.content,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : undefined,
        attachments: Array.isArray(m.attachments)
          ? m.attachments
              .filter((a: any) => a && typeof a.name === 'string' && typeof a.text === 'string')
              .map((a: any) => ({ name: a.name, text: a.text }))
          : undefined,
      })),
    })
  }
  if (out.length === 0) {
    throw new Error(
      'Dosyada içe aktarılabilir sohbet bulunamadı. Beklenen biçim: {"chats":[{"title":"...","messages":[{"role":"user","content":"..."}]}]}',
    )
  }
  return out
}

export async function exportChat(ctx: AppContext, id: string, format: 'md' | 'json') {
  const chat = ctx.store.chats.get(id)
  if (!chat) throw new Error('Sohbet bulunamadı.')
  const messages = ctx.store.messages.listByChat(id)
  const safe = chat.title.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'sohbet'
  const win: BrowserWindow | null = ctx.state.win

  if (format === 'md') {
    const res = await dialog.showSaveDialog(win!, {
      title: 'Sohbeti Markdown olarak dışa aktar',
      defaultPath: safe + '.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    })
    if (res.canceled || !res.filePath) return { canceled: true }
    fs.writeFileSync(res.filePath, chatToMarkdown(chat, messages), 'utf-8')
    return { ok: true, path: res.filePath }
  }

  const res = await dialog.showSaveDialog(win!, {
    title: 'Sohbeti JSON olarak dışa aktar',
    defaultPath: safe + '.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (res.canceled || !res.filePath) return { canceled: true }
  fs.writeFileSync(res.filePath, chatToJson(chat, messages), 'utf-8')
  return { ok: true, path: res.filePath }
}

export async function importChats(ctx: AppContext) {
  const win = ctx.state.win
  const res = await dialog.showOpenDialog(win!, {
    title: 'JSON sohbet dosyası seç',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  })
  if (res.canceled || !res.filePaths?.length) return { canceled: true }
  const raw = fs.readFileSync(res.filePaths[0], 'utf-8')
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('Dosya geçerli bir JSON dosyası değil.')
  }
  const chats = normalizeImport(data)
  for (const c of chats) {
    const created = ctx.store.chats.create(null)
    ctx.store.chats.rename(created.id, c.title)
    for (const m of c.messages) {
      const attachments = (m.attachments ?? []).map((a) => ({
        id: randomUUID(),
        name: a.name,
        mime: 'text/plain',
        kind: 'text' as const,
        size: (a.text ?? '').length,
        text: a.text,
        chunkCount: Math.max(1, Math.ceil((a.text ?? '').length / 4000)),
      }))
      ctx.store.messages.insert({
        chatId: created.id,
        role: m.role,
        content: m.content,
        attachments: attachments.length ? attachments : null,
      })
    }
  }
  return { ok: true, count: chats.length }
}
