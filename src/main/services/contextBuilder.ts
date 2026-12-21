import type {
  AppSettings,
  Attachment,
  Folder,
  MemoryItem,
  Message,
} from '../../shared/types'
import type { ApiChatMessage } from '../providers/types'
import { splitChunks } from './fileExtract'

const STOP_WORDS = new Set([
  'bir', 've', 'bu', 'şu', 'için', 'ile', 'ama', 'veya', 'de', 'da', 'mi', 'mı', 'ne',
  'ben', 'sen', 'o', 'biz', 'siz', 'onlar', 'var', 'yok', 'daha', 'çok', 'az', 'gibi',
  'kadar', 'sonra', 'önce', 'olarak', 'the', 'and', 'lutfen', 'lütfen', 'acaba',
])

export function keywords(text: string): string[] {
  return text
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
}

/** Anahtar kelime puanına göre ilgili bellek kayıtlarını seçer; boşluk kalırsa en yenilerle doldurur. */
export function selectMemories(all: MemoryItem[], recentText: string, max = 8): MemoryItem[] {
  if (all.length === 0) return []
  const kw = new Set(keywords(recentText))
  const scored = all
    .map((m) => {
      let s = 0
      for (const w of keywords(m.content)) if (kw.has(w)) s++
      return { m, s }
    })
    .sort((a, b) => b.s - a.s || Date.parse(b.m.updatedAt) - Date.parse(a.m.updatedAt))
  const matched = scored.filter((x) => x.s > 0).slice(0, max).map((x) => x.m)
  const newest = [...all].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const out: MemoryItem[] = []
  for (const m of [...matched, ...newest]) {
    if (out.length >= max) break
    if (!out.find((o) => o.id === m.id)) out.push(m)
  }
  return out
}

export function buildSystemPrompt(
  settings: AppSettings,
  folder: Folder | null,
  memories: MemoryItem[],
): string {
  const parts: string[] = []
  const base = settings.systemPrompt?.trim()
  if (base) parts.push(base)
  if (folder?.systemPrompt?.trim()) {
    parts.push(`[Bu klasör için özel talimatlar: ${folder.name}]\n${folder.systemPrompt.trim()}`)
  }
  if (settings.memoryEnabled && memories.length > 0) {
    parts.push(
      '[Kalıcı Bellek] Aşağıdaki bilgiler kullanıcı hakkında daha önce doğrulanmış bilgilerdir; yanıtlarında bunları göz önünde bulundur:\n' +
        memories.map((m) => '- ' + m.content).join('\n'),
    )
  }
  parts.push('Bugünün tarihi: ' + new Date().toLocaleDateString('tr-TR', { dateStyle: 'full' }) + '.')
  return parts.join('\n\n')
}

export const ATTACH_PER_FILE_CAP = 24_000
export const ATTACH_TOTAL_BUDGET = 60_000

export function buildApiMessages(system: string, history: Message[], visionEnabled: boolean): ApiChatMessage[] {
  const out: ApiChatMessage[] = [{ role: 'system', content: system }]
  const userIdxs = history.map((m, i) => (m.role === 'user' ? i : -1)).filter((i) => i >= 0)
  const recentUserIdxs = new Set(userIdxs.slice(-3))
  let budget = ATTACH_TOTAL_BUDGET

  history.forEach((m, idx) => {
    if (m.role === 'assistant') {
      out.push({ role: 'assistant', content: m.content })
      return
    }
    if (m.role !== 'user') return

    let text = m.content
    const images: string[] = []
    const notes: string[] = []

    if (m.attachments?.length) {
      const fileParts: string[] = []
      for (const a of m.attachments) {
        if (a.kind === 'image') {
          if (visionEnabled && a.dataUrl && recentUserIdxs.has(idx)) {
            images.push(a.dataUrl)
          } else {
            notes.push(`(görsel: ${a.name}${visionEnabled ? '' : ' — seçili model görsel desteklemiyor'})`)
          }
        } else if (a.text) {
          const takeLen = Math.min(a.text.length, ATTACH_PER_FILE_CAP, Math.max(0, budget))
          const take = a.text.slice(0, takeLen)
          budget -= take.length
          const more = takeLen < a.text.length
          fileParts.push(
            `[Ek dosya: ${a.name}] (toplam ${a.chunkCount ?? 1} bölüm, her bölüm ~4000 karakter)\n${take}` +
              (more ? `\n(Dosyanın devamı var; 'dosya_bolumu_oku' aracıyla istediğiniz bölümü okuyabilirsiniz.)` : ''),
          )
        }
      }
      if (fileParts.length > 0) text += '\n\n' + fileParts.join('\n\n')
      if (notes.length > 0) text += '\n\n' + notes.join('\n')
    }

    if (images.length > 0) {
      out.push({
        role: 'user',
        content: [{ type: 'text', text }, ...images.map((u) => ({ type: 'image_url' as const, image_url: { url: u } }))],
      })
    } else {
      out.push({ role: 'user', content: text })
    }
  })

  return out
}

export interface ChunkedFile {
  attachmentId: string
  name: string
  chunks: string[]
}

export function extractAttachmentChunks(attachments: Attachment[] | null): ChunkedFile[] {
  if (!attachments) return []
  return attachments
    .filter((a) => a.kind === 'text' && a.text)
    .map((a) => ({ attachmentId: a.id, name: a.name, chunks: splitChunks(a.text!) }))
}
