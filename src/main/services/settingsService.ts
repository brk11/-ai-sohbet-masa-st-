import type { Store } from '../db/store'
import type { SecretStore } from './safeStore'
import type { AppSettings, SettingsInfo } from '../../shared/types'

export class SettingsService {
  constructor(
    private store: Store,
    private secrets: SecretStore,
  ) {}

  info(): SettingsInfo {
    const app = this.store.settings.getApp()
    return {
      ...app,
      apiKeySet: this.secrets.has(),
      encryptionAvailable: this.secrets.isAvailable(),
    }
  }

  save(patch: Partial<AppSettings>): SettingsInfo {
    const next = this.store.settings.saveApp(patch)
    return { ...next, apiKeySet: this.secrets.has(), encryptionAvailable: this.secrets.isAvailable() }
  }

  setApiKey(key: string): { ok: boolean; message: string } {
    const trimmed = (key ?? '').trim()
    if (trimmed) {
      this.secrets.save(trimmed)
      return { ok: true, message: 'API anahtarı güvenli şekilde kaydedildi (sistem şifrelemesi).' }
    }
    this.secrets.clear()
    return { ok: true, message: 'API anahtarı silindi.' }
  }

  clearApiKey(): SettingsInfo {
    this.secrets.clear()
    return this.info()
  }

  apiKey(): string | null {
    return this.secrets.load()
  }
}
