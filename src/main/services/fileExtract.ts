import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import mammoth from 'mammoth'
// pdf-parse'ın ana girişindeki hatalı test dosyası davranışını atlamak için lib girişi kullanılır
import pdfParse from 'pdf-parse/lib/pdf-parse.js'
import type { Attachment } from '../../shared/types'
import { CHUNK_OVERLAP, CHUNK_SIZE, IMAGE_EXTENSIONS, MAX_FILE_BYTES, MAX_IMAGE_BYTES, STORE_TEXT_CAP, TEXT_EXTENSIONS } from '../../shared/constants'

const EXT_TO_MIME: Record<string, string> = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.markdown': 'text/markdown', '.csv': 'text/csv',
  '.json': 'application/json', '.log': 'text/plain', '.yml': 'text/yaml', '.yaml': 'text/yaml',
  '.xml': 'text/xml', '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript',
  '.ts': 'text/typescript', '.tsx': 'text/typescript', '.jsx': 'text/javascript',
  '.py': 'text/x-python', '.java': 'text/x-java-source', '.kt': 'text/x-kotlin',
  '.c': 'text/x-c', '.h': 'text/x-c', '.cpp': 'text/x-c++', '.hpp': 'text/x-c++',
  '.cs': 'text/x-csharp', '.go': 'text/x-go', '.rs': 'text/x-rust', '.rb': 'text/x-ruby',
  '.php': 'text/x-php', '.swift': 'text/x-swift', '.scala': 'text/x-scala', '.sql': 'text/x-sql',
  '.sh': 'text/x-shellscript', '.bash': 'text/x-shellscript', '.bat': 'text/x-msdos-batch',
  '.ps1': 'text/x-powershell', '.psm1': 'text/x-powershell', '.ini': 'text/plain',
  '.cfg': 'text/plain', '.conf': 'text/plain', '.toml': 'text/plain', '.env': 'text/plain',
  '.r': 'text/x-r', '.dart': 'text/x-dart', '.vue': 'text/x-vue', '.svelte': 'text/x-svelte',
  '.lua': 'text/x-lua', '.pl': 'text/x-perl', '.scss': 'text/x-scss',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.bmp': 'image/bmp',
  '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i).toLowerCase() : ''
}

export function splitChunks(text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  if (text.length <= size) return [text]
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    out.push(text.slice(i, i + size))
    if (i + size >= text.length) break
    i += size - overlap
  }
  return out
}

const UNSUPPORTED_MSG =
  'Desteklenmeyen dosya türü. Desteklenenler: txt, md, pdf, docx, csv, json, kod dosyaları ve resimler.'

export class FileExtractService {
  /** Dosya yolundan metin/görsel çıkarır ve parça sayısını hesaplar. */
  async extractPath(p: string): Promise<Attachment> {
    let stat: fs.Stats
    try {
      stat = fs.statSync(p)
    } catch {
      throw new Error('Dosya bulunamadı veya okunamadı: ' + p)
    }
    const name = path.basename(p)
    const ext = extOf(name)

    if (stat.size > MAX_FILE_BYTES) {
      throw new Error(`Dosya çok büyük (en fazla ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB).`)
    }

    if (IMAGE_EXTENSIONS.includes(ext)) {
      const buf = fs.readFileSync(p)
      const mime = EXT_TO_MIME[ext] ?? 'image/png'
      return this.finalizeImage({ id: randomUUID(), name, mime, size: buf.length, dataUrl: `data:${mime};base64,${buf.toString('base64')}` })
    }

    if (ext === '.pdf') {
      const buf = fs.readFileSync(p)
      let text = ''
      try {
        const result = await pdfParse(buf)
        text = (result?.text ?? '').replace(/\r\n/g, '\n').trim()
      } catch (err: any) {
        throw new Error('PDF okunamadı: ' + (err?.message ?? 'bilinmeyen hata'))
      }
      if (!text) text = '(PDF içinde seçilebilir metin bulunamadı.)'
      return this.finalizeText({ id: randomUUID(), name, mime: 'application/pdf', size: stat.size, text })
    }

    if (ext === '.docx') {
      const buf = fs.readFileSync(p)
      let text = ''
      try {
        const result = await mammoth.extractRawText({ buffer: buf })
        text = (result?.value ?? '').replace(/\r\n/g, '\n').trim()
      } catch (err: any) {
        throw new Error('DOCX okunamadı: ' + (err?.message ?? 'bilinmeyen hata'))
      }
      if (!text) text = '(DOCX içinde metin bulunamadı.)'
      return this.finalizeText({ id: randomUUID(), name, mime: EXT_TO_MIME[ext], size: stat.size, text })
    }

    if (TEXT_EXTENSIONS.includes(ext)) {
      const buf = fs.readFileSync(p)
      if (buf.includes(0)) throw new Error(UNSUPPORTED_MSG)
      const text = buf.toString('utf-8').replace(/\r\n/g, '\n')
      return this.finalizeText({ id: randomUUID(), name, mime: EXT_TO_MIME[ext] ?? 'text/plain', size: stat.size, text })
    }

    throw new Error(UNSUPPORTED_MSG)
  }

  /** Panodan gelen (yolu olmayan) veriyi kaydeder. */
  async ingestData(payload: {
    name: string
    mime: string
    size: number
    dataUrl?: string
    text?: string
  }): Promise<Attachment> {
    const mime = payload.mime || 'application/octet-stream'
    if (mime.startsWith('image/') || (payload.dataUrl ?? '').startsWith('data:image/')) {
      if ((payload.size ?? 0) > MAX_IMAGE_BYTES) {
        throw new Error(`Görsel çok büyük (en fazla ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB).`)
      }
      if (!payload.dataUrl) throw new Error('Görsel verisi okunamadı.')
      return this.finalizeImage({
        id: randomUUID(),
        name: payload.name || 'gorsel.png',
        mime: mime === 'application/octet-stream' ? 'image/png' : mime,
        size: payload.size ?? 0,
        dataUrl: payload.dataUrl,
      })
    }
    if (typeof payload.text === 'string') {
      if ((payload.size ?? 0) > MAX_FILE_BYTES) {
        throw new Error(`Dosya çok büyük (en fazla ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB).`)
      }
      return this.finalizeText({
        id: randomUUID(),
        name: payload.name || 'pano-metni.txt',
        mime: mime.startsWith('text/') || mime === 'application/json' ? mime : 'text/plain',
        size: payload.size ?? payload.text.length,
        text: payload.text,
      })
    }
    throw new Error(UNSUPPORTED_MSG)
  }

  private finalizeImage(att: {
    id: string
    name: string
    mime: string
    size: number
    dataUrl: string
  }): Attachment {
    return { ...att, kind: 'image' }
  }

  private finalizeText(att: {
    id: string
    name: string
    mime: string
    size: number
    text: string
  }): Attachment {
    let text = att.text
    let truncated = false
    if (text.length > STORE_TEXT_CAP) {
      text = text.slice(0, STORE_TEXT_CAP)
      truncated = true
    }
    const chunkCount = splitChunks(text).length
    return {
      id: att.id,
      name: att.name,
      mime: att.mime,
      kind: 'text',
      size: att.size,
      text,
      truncated,
      chunkCount,
    }
  }
}
