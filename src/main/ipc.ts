import { ipcMain } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import type { AppContext } from './appContext'
import type { Attachment } from '../shared/types'
import { describeProviderError } from './providers/errors'
import { exportChat, importChats } from './services/exportImport'

function describeIpcError(err: any): string {
  if (err instanceof Error && err.message) return err.message
  return 'Beklenmeyen bir hata oluştu.'
}

export function registerIpc(ctx: AppContext): void {
  const S = ctx.store
  const handle = (channel: string, fn: (e: IpcMainInvokeEvent, ...args: any[]) => unknown) => {
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        return await fn(event, ...args)
      } catch (err) {
        throw new Error(describeIpcError(err))
      }
    })
  }

  // ---------- Ayarlar ----------
  handle('settings:get', () => ctx.settings.info())
  handle('settings:save', (_e, patch) => ctx.settings.save(patch ?? {}))
  handle('settings:set-api-key', (_e, key: string) => ctx.settings.setApiKey(String(key ?? '')))
  handle('settings:clear-api-key', () => ctx.settings.clearApiKey())
  handle('settings:test', async () => {
    try {
      return await ctx.chat.testConnection()
    } catch (err) {
      return { ok: false, message: describeProviderError(err) }
    }
  })

  // ---------- Sohbetler ----------
  handle('chats:list', () => S.chats.list())
  handle('chats:create', (_e, folderId?: string | null) => S.chats.create(folderId ?? null))
  handle('chats:get', (_e, id: string) => {
    const chat = S.chats.get(id)
    if (!chat) throw new Error('Sohbet bulunamadı.')
    return { chat, messages: S.messages.listByChat(id) }
  })
  handle('chats:rename', (_e, id: string, title: string) => {
    const t = String(title ?? '').trim().slice(0, 80)
    if (!t) throw new Error('Sohbet başlığı boş olamaz.')
    S.chats.rename(id, t)
  })
  handle('chats:delete', (_e, id: string) => {
    void ctx.chat.stop(id)
    S.chats.deleteChat(id)
  })
  handle('chats:pin', (_e, id: string, pinned: boolean) => S.chats.pin(id, !!pinned))
  handle('chats:set-folder', (_e, id: string, folderId: string | null) => S.chats.setFolder(id, folderId ?? null))
  handle('chats:export', (_e, id: string, format: 'md' | 'json') => exportChat(ctx, id, format === 'md' ? 'md' : 'json'))
  handle('chats:import', () => importChats(ctx))

  // ---------- Klasörler ----------
  handle('folders:list', () => S.folders.list())
  handle('folders:create', (_e, name: string) => {
    const n = String(name ?? '').trim().slice(0, 60)
    if (!n) throw new Error('Klasör adı boş olamaz.')
    return S.folders.create(n)
  })
  handle('folders:update', (_e, id: string, patch: { name?: string; systemPrompt?: string | null }) =>
    S.folders.update(id, patch ?? {}),
  )
  handle('folders:delete', (_e, id: string) => S.folders.delete(id))

  // ---------- Mesajlar / akış ----------
  handle('chat:send', (_e, chatId: string, content: string, attachments: Attachment[]) =>
    ctx.chat.send(chatId, String(content ?? ''), Array.isArray(attachments) ? attachments : []),
  )
  handle('chat:stop', (_e, chatId: string) => ctx.chat.stop(chatId))
  handle('chat:regenerate', (_e, chatId: string) => ctx.chat.regenerate(chatId))
  handle('chat:edit-resend', (_e, chatId: string, messageId: string, content: string) =>
    ctx.chat.editAndResend(chatId, messageId, String(content ?? '')),
  )
  handle('message:delete', (_e, messageId: string) => S.messages.deleteMessage(messageId))

  // ---------- Dosyalar ----------
  handle('file:extract-path', (_e, p: string) => ctx.files.extractPath(String(p ?? '')))
  handle('file:ingest-data', (_e, payload) => ctx.files.ingestData(payload ?? {}))

  // ---------- Bellek ----------
  handle('memory:list', (_e, q?: string) => S.memories.list(q))
  handle('memory:add', (_e, content: string) => S.memories.add(String(content ?? ''), null, 'approved'))
  handle('memory:update', (_e, id: string, content: string) => S.memories.update(id, String(content ?? '')))
  handle('memory:delete', (_e, id: string) => S.memories.delete(id))
  handle('memory:approve', (_e, id: string) => S.memories.setStatus(id, 'approved'))
  handle('memory:clear', () => {
    S.memories.clear()
    return { ok: true }
  })

  // ---------- Şablonlar ----------
  handle('templates:list', () => S.templates.list())
  handle('templates:add', (_e, title: string, content: string) =>
    S.templates.add(String(title ?? ''), String(content ?? '')),
  )
  handle('templates:update', (_e, id: string, patch: { title?: string; content?: string }) =>
    S.templates.update(id, patch ?? {}),
  )
  handle('templates:delete', (_e, id: string) => S.templates.delete(id))

  // ---------- Arama / sistem ----------
  handle('search:all', (_e, q: string) => S.search.all(String(q ?? '')))
  handle('sys:versions', () => ({
    app: (global as any).__appVersion ?? '1.0.0',
    electron: process.versions.electron ?? '',
    node: process.versions.node ?? '',
    chrome: process.versions.chrome ?? '',
  }))
}
