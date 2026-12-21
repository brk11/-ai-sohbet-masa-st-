import { OpenAICompatProvider } from './openai-compat'
import type { Provider } from './types'

/**
 * Provider kayıt defteri.
 * Yeni bir provider eklemek: bu klasöre yeni bir dosya ekleyin,
 * buraya bir satır ile kaydedin ve chatService içinde adını kullanın.
 */
const registry = new Map<string, Provider>()

registry.set('openai-compat', new OpenAICompatProvider())

export function getProvider(name = 'openai-compat'): Provider {
  const p = registry.get(name)
  if (!p) throw new Error(`Bilinmeyen sağlayıcı: ${name}`)
  return p
}

export const providerRegistry = registry
