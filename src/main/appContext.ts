import { app, BrowserWindow } from 'electron'
import path from 'node:path'
import { openDatabase } from './db/database'
import { Store } from './db/store'
import { SecretStore } from './services/safeStore'
import { SettingsService } from './services/settingsService'
import { FileExtractService } from './services/fileExtract'
import { ChatService } from './services/chatService'
import { ToolRegistry } from './tools/registry'
import type { ChatEvent } from '../shared/types'

export interface AppState {
  win: BrowserWindow | null
  tray: any
  isQuitting: boolean
}

export interface AppContext {
  userDataDir: string
  store: Store
  secrets: SecretStore
  settings: SettingsService
  files: FileExtractService
  tools: ToolRegistry
  chat: ChatService
  state: AppState
  emit(e: ChatEvent): void
}

export function createContext(): AppContext {
  const userDataDir = app.getPath('userData')
  const store = new Store(openDatabase(path.join(userDataDir, 'sohbet.db')))
  const secrets = new SecretStore(path.join(userDataDir, 'api-key.bin'))
  const settings = new SettingsService(store, secrets)
  const files = new FileExtractService()
  const tools = new ToolRegistry(path.join(__dirname, '../tools'))
  const state: AppState = { win: null, tray: null, isQuitting: false }

  const ctx: AppContext = {
    userDataDir,
    store,
    secrets,
    settings,
    files,
    tools,
    state,
    chat: undefined as unknown as ChatService,
    emit: (e: ChatEvent) => {
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send('chat:event', e)
      }
    },
  }
  ctx.chat = new ChatService(ctx)
  return ctx
}
