import type { ToolDef } from './types'

export const tool: ToolDef = {
  name: 'dosya_bolumu_oku',
  description:
    'Konuşmaya eklenmiş büyük bir dosyanın istenen bölümünü okur. Her bölüm yaklaşık 4000 karakterdir. dosyaAdi ve bolum (1 tabanlı) verin.',
  parameters: {
    type: 'object',
    properties: {
      dosyaAdi: { type: 'string', description: 'Okunacak ek dosyanın adı' },
      bolum: { type: 'number', description: 'Okunacak bölüm numarası (1 tabanlı)' },
      adet: { type: 'number', description: 'Kaç bölüm okunacak (varsayılan 1, en fazla 5)' },
    },
    required: ['dosyaAdi', 'bolum'],
    additionalProperties: false,
  },
  execute: (args, ctx) => {
    const dosyaAdi = String(args?.dosyaAdi ?? '').trim()
    let bolum = Math.floor(Number(args?.bolum ?? 1))
    let adet = Math.min(5, Math.max(1, Math.floor(Number(args?.adet ?? 1))))

    const files = ctx.getFileChunks()
    if (files.length === 0) return 'Bu konuşmada okunabilir ek dosya yok.'
    const file = files.find((f) => f.name.toLocaleLowerCase('tr') === dosyaAdi.toLocaleLowerCase('tr'))
    if (!file) {
      return `Bu adda bir dosya bulunamadı. Ekli dosyalar: ${files.map((f) => f.name).join(', ')}`
    }
    const n = file.chunks.length
    if (bolum < 1) bolum = 1
    if (bolum > n) return `Bölüm numarası aralık dışında. ${file.name} toplam ${n} bölüm içeriyor.`
    adet = Math.min(adet, n - bolum + 1)
    const parts = file.chunks.slice(bolum - 1, bolum - 1 + adet)
    const son = bolum - 1 + adet >= n ? '\n\n(Dosya sonu.)' : `\n\n(Daha fazla bölüm var: ${bolum + adet}..${n})`
    return `${file.name} — Bölüm ${bolum}${adet > 1 ? `-${bolum - 1 + adet}` : ''}/${n}\n\n${parts.join('\n\n')}${son}`
  },
}
