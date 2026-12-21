// Ajan döngüsü: sistem istemi, geçmiş kırpma, araç çağrıları, onay, özetleme
import fs from 'node:fs'
import path from 'node:path'
import { TOOLS, TOOL_INFO, presentTool, executeTool } from './tools.mjs'
import { chatStream, complete, withRetry, ProviderError, isAbortError } from './provider.mjs'
import { truncate } from './util.mjs'

function readAgentsFile(root) {
  for (const name of ['AGENTS.md', 'agents.md', 'AGENTS.MD', 'FREEBUFF.md', 'freebuff.md']) {
    try {
      const p = path.join(root, name)
      if (fs.statSync(p).isFile()) {
        return { name, text: fs.readFileSync(p, 'utf8') }
      }
    } catch {
      // yoksay
    }
  }
  return null
}

function topLevelListing(root) {
  try {
    const entries = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => !['node_modules', '.git', 'dist', 'release', 'build', '.next', 'coverage'].includes(e.name))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, 40)
    return entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join(', ')
  } catch {
    return '(okunamadı)'
  }
}

export function buildSystemPrompt({ cfg, root, todos = [] }) {
  const today = new Date().toLocaleDateString('tr-TR', { dateStyle: 'full' })
  const parts = []

  parts.push(
    [
      'Sen "AI Sohbet CLI" adlı, terminalde çalışan bir yazılım geliştirme ajanısın. Kullanıcının bilgisayarında, belirtilen çalışma alanında çalışırsın.',
      '',
      'Temel kurallar:',
      '1. Kullanıcıya Türkçe yanıt ver. Kullanıcı başka bir dilde yazarsa o dilde yanıt ver.',
      '2. Dosyalar ve proje hakkında iddia etmeden önce araçları kullan ve gerçek içeriği oku. Araç sonucu uydurma; yalnızca gerçek araç çıktılarına dayan.',
      '3. Bir dosyayı değiştirmeden önce onu read_file ile oku. Küçük ve hedefli değişiklikler için edit_file, yeni dosya veya tamamen yeniden yazım için write_file kullan.',
      '4. Çok adımlı işlerde todo_write ile kısa bir plan oluştur ve her adımda durumu güncelle. Basit sorularda veya selamlaşmada plan oluşturma, araç çağırma.',
      '5. Değişiklikten sonra mümkünse uygun doğrulama komutunu (derleme, test, lint) run_command ile çalıştır ve sonucu kullanıcıya bildir. Doğrulayamadığın bir şeyi doğrulandı diye söyleme.',
      '6. Yazma, düzenleme ve komut çalıştırma işlemleri için kullanıcıdan onay istenir. Kullanıcı reddederse ısrar etme; nedenini açıkla ve alternatif öner.',
      '7. Büyük dosyaları baştan sona okuma; read_file offset/limit, search_files ve list_dir ile hedefli çalış. Gereksiz büyük çıktı üretme.',
      '8. Yanıtlarını Markdown ile yaz. Dosya yollarını göreli biçimde belirt. Kod bloklarında dil etiketi kullan. Yanıtların kısa, net ve doğrudan olsun; gereksiz açıklama yapma.',
      '9. Bir işi bitirdiğinde yapılan değişiklikleri ve doğrulama sonucunu kısa maddeler halinde özetle.',
      '10. Kullanıcı istemedikçe çalışma alanı dışındaki yollara erişmeye çalışma. Gizli anahtarları, şifreleri veya API anahtarlarını dosyalara yazma ve çıktıya basma.',
    ].join('\n'),
  )

  parts.push(`Çalışma alanı: ${root}`)
  parts.push(`İşletim sistemi: ${process.platform === 'win32' ? 'Windows' : process.platform}. Bugünün tarihi: ${today}.`)

  const listing = topLevelListing(root)
  if (listing) parts.push(`Çalışma alanındaki üst düzey dosya ve klasörler: ${listing}`)

  const agents = readAgentsFile(root)
  if (agents) parts.push(`[Proje talimatları (${agents.name})]\n${truncate(agents.text, 8000)}`)

  const memories = (cfg.memories || []).filter((m) => typeof m === 'string' && m.trim())
  if (memories.length > 0) {
    parts.push('[Kalıcı bellek] Kullanıcı hakkında daha önce kaydedilmiş bilgiler; yanıtlarında bunları dikkate al:\n' + memories.map((m) => `- ${m}`).join('\n'))
  }

  if (Array.isArray(todos) && todos.length > 0) {
    parts.push(
      '[Görev planı]\n' +
        todos
          .map((t) => `${t.status === 'completed' ? '[x]' : t.status === 'in_progress' ? '[~]' : '[ ]'} ${t.content}`)
          .join('\n'),
    )
  }

  return parts.join('\n\n')
}

function messageCost(m) {
  let cost = String(m.content ?? '').length + 24
  if (m.tool_calls) cost += JSON.stringify(m.tool_calls).length
  return cost
}

/** Bağlamı son mesajlardan başlayarak sınırlar; araç/çağrı eşleşmesini bozmaz. */
export function buildHistory(messages, { maxMessages = 80, maxChars = 160_000 } = {}) {
  const src = Array.isArray(messages) ? messages : []
  let start = src.length
  let total = 0
  let count = 0
  while (start > 0 && count < maxMessages) {
    const cost = messageCost(src[start - 1])
    if (count > 0 && total + cost > maxChars) break
    total += cost
    start--
    count++
  }
  // Baştaki sahipsiz tool sonuçlarını ve araç çağrısı içeren asistan mesajlarını atla
  while (start < src.length) {
    const m = src[start]
    if (m.role === 'tool' || (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0)) start++
    else break
  }
  // Geçmişi kullanıcı mesajıyla başlat (çağrı/sonuç dengesini korur)
  while (start < src.length && src[start].role !== 'user') start++
  return src.slice(start)
}

function emptyAnswerError(reasoning, finishReason) {
  if (reasoning && reasoning.trim() && finishReason === 'length') {
    return new ProviderError(
      'Model yanıt yazmadan token sınırına ulaştı (düşünme aşaması). /set maxtokens 16384 deneyin veya /thinking off yapın.',
    )
  }
  if (reasoning && reasoning.trim()) {
    return new ProviderError('Model yanıt yazmadan düşünme aşamasında bitti. Tekrar deneyin veya /thinking off yapın.')
  }
  return new ProviderError('Model boş yanıt döndürdü. Tekrar deneyin veya /model ile farklı bir model seçin.')
}

/**
 * Ajan döngüsü.
 * opts: { cfg, apiKey, root, messages, todos, approve(req)->'yes'|'no'|'cancel', callbacks, signal, saveSession, addUsage }
 * Döner: { aborted }
 */
export async function runAgent(opts) {
  const { cfg, apiKey, root, messages, todos = [], approve, saveSession, addUsage } = opts
  const cb = opts.callbacks || {}
  const signal = opts.signal
  const maxRounds = Math.max(1, cfg.maxRounds || 30)
  let rounds = 0
  let aborted = false

  while (true) {
    if (signal?.aborted) {
      aborted = true
      break
    }
    const allowTools = rounds < maxRounds
    const system = buildSystemPrompt({ cfg, root, todos })
    const history = buildHistory(messages)
    const apiMessages = [{ role: 'system', content: system }, ...history]
    const tools = allowTools
      ? TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
      : undefined

    cb.onRoundStart?.()
    let roundContent = ''
    let roundReasoning = ''
    let emitted = false

    const runOnce = () =>
      chatStream(
        { ...cfg, apiKey },
        apiMessages,
        { tools },
        {
          onDelta: (d) => {
            emitted = true
            roundContent += d
            cb.onDelta?.(d)
          },
          onReasoning: (d) => {
            roundReasoning += d
            cb.onReasoning?.(d)
          },
        },
        signal,
      )

    let result
    try {
      result = await withRetry(runOnce, {
        signal,
        maxRetries: 2,
        onRetry: (attempt, max, message) => cb.onRetry?.(attempt, max, message),
        shouldRetry: () => !emitted,
      })
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        aborted = true
        if (roundContent.trim()) messages.push({ role: 'assistant', content: roundContent })
        cb.onRoundEnd?.({ aborted: true })
        break
      }
      cb.onRoundEnd?.({ error: true })
      throw err
    }

    if (signal?.aborted) {
      aborted = true
      if (roundContent.trim()) messages.push({ role: 'assistant', content: roundContent })
      cb.onRoundEnd?.({ aborted: true })
      break
    }

    if (result.usage) addUsage?.(result.usage)
    const toolCalls = result.toolCalls || []

    if (toolCalls.length > 0 && allowTools) {
      const assistantMsg = {
        role: 'assistant',
        content: result.content || '',
        tool_calls: toolCalls.map((tc, i) => ({
          id: tc.id || `call_${Date.now().toString(36)}_${i}`,
          type: 'function',
          function: { name: tc.name, arguments: tc.arguments || '{}' },
        })),
      }
      messages.push(assistantMsg)
      cb.onRoundEnd?.({ toolRound: true })
      saveSession?.()

      let cancelRest = false
      for (let i = 0; i < assistantMsg.tool_calls.length; i++) {
        const call = assistantMsg.tool_calls[i]
        const tc = toolCalls[i]
        const name = call.function.name
        const rawArgs = tc.arguments
        let args = {}
        let parseError = null
        if (typeof rawArgs === 'string' && rawArgs.trim()) {
          try {
            const parsed = JSON.parse(rawArgs)
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed
            else parseError = new Error('Argüman bir nesne (JSON object) olmalı')
          } catch (err) {
            parseError = err
          }
        } else if (rawArgs && typeof rawArgs === 'object') {
          args = rawArgs
        }

        let out = ''
        let ok = true

        if (cancelRest) {
          out = 'İptal edildi; bu araç çalıştırılmadı.'
          ok = false
        } else if (parseError) {
          const present = { summary: '(geçersiz argümanlar)', preview: [], mutating: false }
          cb.onToolStart?.(name, present)
          out = `Hata: araç argümanları geçerli JSON değil (${parseError.message}).`
          ok = false
        } else {
          const info = TOOL_INFO[name]
          const present = presentTool(name, args, root)
          cb.onToolStart?.(name, present)
          if (!info) {
            out = `Hata: bilinmeyen araç "${name}". Kullanılabilir araçlar: ${Object.keys(TOOL_INFO).join(', ')}`
            ok = false
          } else {
            let decision = 'yes'
            if (present.mutating) {
              if (typeof approve !== 'function') decision = 'no'
              else if (signal?.aborted) decision = 'cancel'
              else {
                try {
                  decision = await approve({ tool: name, summary: present.summary, preview: present.preview, mutating: true })
                } catch {
                  decision = 'no'
                }
              }
            }
            if (decision === 'no' || decision === 'deny' || decision === 'cancel') {
              out = 'Kullanıcı bu işlemi reddetti; araç çalıştırılmadı. Israr etme; gerekirse alternatif öner veya kullanıcıya sor.'
              ok = false
              if (decision === 'cancel') {
                aborted = true
                cancelRest = true
              }
            } else {
              try {
                out = await executeTool(name, args, {
                  root,
                  todos,
                  onTodos: (list) => {
                    cb.onTodos?.(list)
                    saveSession?.()
                  },
                })
              } catch (err) {
                out = `Hata: ${err?.message ?? String(err)}`
                ok = false
              }
            }
          }
        }

        const andToolResult = String(out ?? '')
        cb.onToolResult?.(name, andToolResult, ok)
        messages.push({ role: 'tool', tool_call_id: call.id, content: andToolResult })
        saveSession?.()

        if (signal?.aborted && !aborted) {
          aborted = true
          cancelRest = true
        }
      }
      if (aborted) break
      rounds++
      continue
    }

    // Son yanıt (araç çağrısı yok veya tur sınırı aşıldı)
    const finalText = result.content || ''
    if (!finalText.trim()) {
      cb.onRoundEnd?.({ error: true })
      throw emptyAnswerError(roundReasoning, result.finishReason)
    }
    messages.push({ role: 'assistant', content: finalText })
    cb.onRoundEnd?.({ finishReason: result.finishReason })
    saveSession?.()
    break
  }

  return { aborted }
}

// ---------- bağlam sıkıştırma (/compact) ----------

function renderTranscript(messages) {
  const nameById = new Map()
  for (const m of messages) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) nameById.set(tc.id, tc.function?.name || 'araç')
    }
  }
  const lines = []
  for (const m of messages) {
    if (m.role === 'user') {
      lines.push(`KULLANICI:\n${truncate(m.content, 4000)}`)
    } else if (m.role === 'assistant') {
      const text = m.content && m.content.trim() ? truncate(m.content, 4000) : '(metin yok)'
      lines.push(`ASİSTAN:\n${text}`)
      if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
        for (const tc of m.tool_calls) {
          const argsText = truncate(String(tc.function?.arguments ?? ''), 400)
          lines.push(`ARAÇ ÇAĞRISI: ${tc.function?.name}(${argsText})`)
        }
      }
    } else if (m.role === 'tool') {
      lines.push(`ARAÇ SONUCU (${nameById.get(m.tool_call_id) || 'araç'}):\n${truncate(m.content, 1500)}`)
    }
  }
  return lines.join('\n\n')
}

export async function compactSession({ cfg, apiKey, session, signal }) {
  const msgs = Array.isArray(session.messages) ? session.messages : []
  if (msgs.length <= 6) return { skipped: true, message: 'Özetlenecek kadar uzun bir konuşma yok.' }

  let cut = msgs.length - 6
  while (cut < msgs.length && msgs[cut].role !== 'user') cut++
  // Son 6 mesajda kullanıcı mesajı yoksa (tek turlu, çok araçlı iş) tamamını özetle
  const older = msgs.slice(0, cut)
  const tail = cut < msgs.length ? msgs.slice(cut) : []
  if (older.length === 0) return { skipped: true, message: 'Özetlenecek kadar uzun bir konuşma yok.' }
  let transcript = renderTranscript(older)
  const MAX = 60_000
  if (transcript.length > MAX) transcript = '... (daha eski kısım kısaltıldı)\n' + transcript.slice(-MAX)

  const before = msgs.length
  const summary = await complete(
    { ...cfg, apiKey },
    [
      {
        role: 'system',
        content:
          'Sen bir kodlama ajanı konuşmasını özetleyen bir asistansın. Konuşmayı Türkçe, kısa ve teknik ayrıntıları koruyacak şekilde özetle. Alınan kararlar, değiştirilen dosyalar, çalıştırılan komutlar ve sonuçları, hata nedenleri ve açık kalan işler önemlidir. Sadece özet metnini yaz.',
      },
      { role: 'user', content: transcript },
    ],
    { temperature: 0.2, maxTokens: 1500 },
    signal,
  )
  if (!summary || !summary.trim()) throw new Error('Özet modeli boş yanıt döndürdü.')

  session.messages = [
    { role: 'user', content: '[Önceki konuşmanın özeti]\n' + summary.trim() },
    { role: 'assistant', content: 'Özeti anladım. Kaldığımız yerden devam edebiliriz.' },
    ...tail,
  ]
  return { skipped: false, before, after: session.messages.length, summary: summary.trim() }
}
