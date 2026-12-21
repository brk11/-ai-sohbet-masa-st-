import type { ToolDef } from './types'

export const tool: ToolDef = {
  name: 'tarih_saat',
  description: 'Şu anki tarih ve saati Türkçe biçimde döndürür. Kullanıcı zaman/saat sorarsa kullan.',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  execute: () => {
    const now = new Date()
    const tarih = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'full' }).format(now)
    const saat = new Intl.DateTimeFormat('tr-TR', { timeStyle: 'medium' }).format(now)
    return `Şu an: ${tarih}, saat ${saat} (yerel saat).`
  },
}
