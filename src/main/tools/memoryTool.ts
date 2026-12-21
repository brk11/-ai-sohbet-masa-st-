import type { ToolDef } from './types'

export const MEMORY_TOOL_NAME = 'kalici_bellege_ekle'

/**
 * İç araç: model bu aracı çağırdığında sohbet akışı bir "bellek önerisi" oluşturur
 * ve kullanıcı onayına sunar. Doğrudan kalıcı kayıt oluşmaz.
 */
export const memoryProposalToolDef: ToolDef = {
  name: MEMORY_TOOL_NAME,
  description:
    'Kullanıcıyla ilgili kalıcı değeri olan bir bilgiyi (isim, tercih, proje, uzun süreli geçerli bağlam) kalıcı belleğe ekleme ÖNERİSİ sunar. Kullanıcı onaylamadan kaydedilmez. Günlük küçük konuşma ayrıntılarını saklama.',
  parameters: {
    type: 'object',
    properties: {
      icerik: { type: 'string', description: 'Tek cümlelik, kalıcı saklanacak bilgi' },
    },
    required: ['icerik'],
    additionalProperties: false,
  },
  execute: () => 'Bu araç yalnızca ana süreç tarafından yürütülür.',
}
