import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ChatEvent, UiAction } from '../shared/types'
import type { RendererApi } from '../shared/api'

const api: RendererApi = {
  // Ayarlar
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  setApiKey: (key) => ipcRenderer.invoke('settings:set-api-key', key),
  clearApiKey: () => ipcRenderer.invoke('settings:clear-api-key'),
  testConnection: () => ipcRenderer.invoke('settings:test'),

  // Sohbetler
  listChats: () => ipcRenderer.invoke('chats:list'),
  createChat: (folderId) => ipcRenderer.invoke('chats:create', folderId ?? null),
  getChat: (id) => ipcRenderer.invoke('chats:get', id),
  renameChat: (id, title) => ipcRenderer.invoke('chats:rename', id, title),
  deleteChat: (id) => ipcRenderer.invoke('chats:delete', id),
  pinChat: (id, pinned) => ipcRenderer.invoke('chats:pin', id, pinned),
  setChatFolder: (id, folderId) => ipcRenderer.invoke('chats:set-folder', id, folderId),
  exportChat: (id, format) => ipcRenderer.invoke('chats:export', id, format),
  importChats: () => ipcRenderer.invoke('chats:import'),

  // Klasörler
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (name) => ipcRenderer.invoke('folders:create', name),
  updateFolder: (id, patch) => ipcRenderer.invoke('folders:update', id, patch),
  deleteFolder: (id) => ipcRenderer.invoke('folders:delete', id),

  // Mesajlar / akış
  sendMessage: (chatId, content, attachments) => ipcRenderer.invoke('chat:send', chatId, content, attachments),
  stopStreaming: (chatId) => ipcRenderer.invoke('chat:stop', chatId),
  regenerate: (chatId) => ipcRenderer.invoke('chat:regenerate', chatId),
  editAndResend: (chatId, messageId, content) =>
    ipcRenderer.invoke('chat:edit-resend', chatId, messageId, content),
  deleteMessage: (messageId) => ipcRenderer.invoke('message:delete', messageId),

  // Dosyalar
  extractFile: (path) => ipcRenderer.invoke('file:extract-path', path),
  ingestFileData: (payload) => ipcRenderer.invoke('file:ingest-data', payload),
  pathForFile: (file: File) => {
    try {
      const p = webUtils.getPathForFile(file)
      return p || null
    } catch {
      return null
    }
  },

  // Bellek
  listMemories: (q) => ipcRenderer.invoke('memory:list', q),
  addMemory: (content) => ipcRenderer.invoke('memory:add', content),
  updateMemory: (id, content) => ipcRenderer.invoke('memory:update', id, content),
  deleteMemory: (id) => ipcRenderer.invoke('memory:delete', id),
  approveMemory: (id) => ipcRenderer.invoke('memory:approve', id),
  clearMemories: () => ipcRenderer.invoke('memory:clear'),

  // Şablonlar
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  addTemplate: (title, content) => ipcRenderer.invoke('templates:add', title, content),
  updateTemplate: (id, patch) => ipcRenderer.invoke('templates:update', id, patch),
  deleteTemplate: (id) => ipcRenderer.invoke('templates:delete', id),

  // Arama / sistem
  searchAll: (q) => ipcRenderer.invoke('search:all', q),
  getVersions: () => ipcRenderer.invoke('sys:versions'),

  // Olaylar
  onChatEvent: (cb) => {
    const listener = (_e: unknown, ev: ChatEvent) => cb(ev)
    ipcRenderer.on('chat:event', listener as any)
    return () => ipcRenderer.removeListener('chat:event', listener as any)
  },
  onUiAction: (cb) => {
    const listener = (_e: unknown, a: UiAction) => cb(a)
    ipcRenderer.on('ui:action', listener as any)
    return () => ipcRenderer.removeListener('ui:action', listener as any)
  },
}

contextBridge.exposeInMainWorld('api', api)
