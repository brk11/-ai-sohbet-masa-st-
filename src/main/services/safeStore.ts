import { safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/**
 * API anahtarını Electron safeStorage ile şifreleyip diske yazar.
 * Anahtar asla koda veya düz metin dosyalara yazılmaz.
 */
export class SecretStore {
  constructor(private file: string) {}

  isAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  save(key: string): void {
    if (!this.isAvailable()) {
      throw new Error(
        'İşletim sistemi seviyesinde şifreleme kullanılamıyor. API anahtarı güvenli şekilde saklanamaz.',
      )
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const buf = safeStorage.encryptString(key)
    fs.writeFileSync(this.file, buf)
  }

  load(): string | null {
    if (!fs.existsSync(this.file)) return null
    try {
      return safeStorage.decryptString(fs.readFileSync(this.file))
    } catch {
      return null
    }
  }

  clear(): void {
    try {
      fs.rmSync(this.file, { force: true })
    } catch {
      /* yoksay */
    }
  }

  has(): boolean {
    return fs.existsSync(this.file)
  }
}
