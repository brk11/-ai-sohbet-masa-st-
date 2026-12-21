#!/usr/bin/env node
// AI Sohbet CLI — terminalde Freebuff benzeri kodlama ajanı (NVIDIA API anahtarı ile)
// Kullanım: node cli/chat.mjs              (npm run cli)
//           node cli/chat.mjs "tek seferlik görev"
//           node cli/chat.mjs -p "görev" --yolo
//           node cli/chat.mjs --key nvapi-... --save
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import readline from 'node:readline'

import {
  CONFIG_FILE,
  SESSIONS_DIR,
  POPULAR_MODELS,
  loadConfig,
  saveConfig,
  readLegacyKey,
  maskKey,
} from './src/config.mjs'
import {
  newSession,
  saveSessionFile,
  listSessions,
  findSession,
  deleteSessionFile,
} from './src/sessions.mjs'
import { listModels, testConnection } from './src/provider.mjs'
import { TOOLS, TOOL_INFO, presentTool, executeTool } from './src/tools.mjs'
import { runAgent, compactSession } from './src/agent.mjs'
import { createTui } from './src/tui.mjs'
import { createInput } from './src/input.mjs'
import { truncate, firstLine, sanitizeSecret } from './src/util.mjs'

const VERSION = '2.0.0'

function helpText() {
  return `AI Sohbet CLI ${VERSION} — NVIDIA API anahtarıyla çalışan, Freebuff benzeri terminal kodlama ajanı

Kullanım:
  npm run cli                              Etkileşimli terminal ajanı
  node cli/chat.mjs                        Etkileşimli terminal ajanı
  node cli/chat.mjs "görev metni"          Tek seferlik görev (yanıt stdout'a, günlük stderr'e)
  node cli/chat.mjs -p "görev"             Tek seferlik görev (çıktıyı boru hattına uygun yazar)
  node cli/chat.mjs --continue             Son oturumu sürdür
  node cli/chat.mjs --resume <id>          Belirtilen oturumu sürdür

Seçenekler:
  --key <anahtar>   NVIDIA API anahtarı (nvapi-...). Yoksa NVIDIA_API_KEY veya kayıtlı anahtar kullanılır.
  --save            --key ile verilen anahtarı yapılandırmaya kaydet
  --model <id>      Kullanılacak model (varsayılan: nvidia/nemotron-3-ultra-550b-a55b)
  --base-url <url>  OpenAI uyumlu API adresi (varsayılan: https://integrate.api.nvidia.com/v1)
  --yolo, --yes     Onay sormadan araçları çalıştır (dosya yazma, komut çalıştırma)
  --continue, -c    Son kayıtlı oturumu sürdür
  --resume <id>     Belirtilen oturumu sürdür (id veya no)
  --no-color        Renkleri kapat
  -p, --prompt <m>  Tek seferlik görev ver ve çık
  -v, --version     Sürüm bilgisi
  -h, --help        Bu yardım metni

Ajan yetenekleri:
  Dosya okuma/yazma/düzenleme, klasör listeleme, dosyalarda arama, terminal komutu çalıştırma,
  web sayfası getirme, görev planı (todo) tutma. Yazma ve komutlar için onay istenir; --yolo atlar.

Anahtar ve yapılandırma:
  Anahtar: https://build.nvidia.com adresinden ücretsiz alınır.
  Yapılandırma: ${CONFIG_FILE}
  Oturumlar   : ${SESSIONS_DIR}
  Etkileşimli modda /key nvapi-... komutu anahtarı kaydeder ve bağlantıyı test eder.

Etkileşimli komutlar için: /help
`
}

function parseArgs(argv) {
  const out = {
    key: null,
    model: null,
    baseUrl: null,
    save: false,
    yolo: false,
    oneShot: null,
    resume: null,
    continue: false,
    noColor: false,
    help: false,
    version: false,
    rest: [],
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const take = (name) => {
      if (i + 1 >= argv.length) throw new Error(`${name} için değer eksik.`)
      return argv[++i]
    }
    if (a === '--help' || a === '-h') out.help = true
    else if (a === '--version' || a === '-v') out.version = true
    else if (a === '--key') out.key = take('--key')
    else if (a.startsWith('--key=')) out.key = a.slice('--key='.length)
    else if (a === '--model') out.model = take('--model')
    else if (a.startsWith('--model=')) out.model = a.slice('--model='.length)
    else if (a === '--base-url') out.baseUrl = take('--base-url')
    else if (a.startsWith('--base-url=')) out.baseUrl = a.slice('--base-url='.length)
    else if (a === '--save') out.save = true
    else if (a === '--yolo' || a === '--yes' || a === '-y') out.yolo = true
    else if (a === '-p' || a === '--prompt') out.oneShot = take(a)
    else if (a.startsWith('--prompt=')) out.oneShot = a.slice('--prompt='.length)
    else if (a === '--resume') out.resume = take('--resume')
    else if (a.startsWith('--resume=')) out.resume = a.slice('--resume='.length)
    else if (a === '--continue' || a === '-c') out.continue = true
    else if (a === '--no-color') out.noColor = true
    else if (a === '--') {
      out.rest.push(...argv.slice(i + 1))
      break
    } else if (a.startsWith('-') && a !== '-') {
      throw new Error(`Bilinmeyen seçenek: ${a}. Yardım için --help.`)
    } else out.rest.push(a)
  }
  if (out.oneShot == null && out.rest.length > 0) out.oneShot = out.rest.join(' ')
  return out
}

function makeTitle(text) {
  const first = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean)
  return first ? truncate(first, 52) : 'Yeni oturum'
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return String(iso || '')
  }
}

function sessionToMarkdown(session, cfg) {
  const lines = [
    `# ${session.title}`,
    '',
    `- Oturum: ${session.id}`,
    `- Tarih: ${formatDate(session.createdAt)}`,
    `- Model: ${cfg.model}`,
    `- Klasör: ${session.cwd}`,
    '',
  ]
  for (const m of session.messages) {
    if (m.role === 'user') {
      lines.push('## Kullanıcı', '', m.content, '')
    } else if (m.role === 'assistant') {
      lines.push('## Asistan', '', m.content || '', '')
      if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
        for (const tc of m.tool_calls) {
          lines.push(`> Araç çağrısı: \`${tc.function?.name}\` ${truncate(String(tc.function?.arguments ?? '').replace(/\s+/g, ' '), 200)}`, '')
        }
      }
    }
  }
  return lines.join('\n') + '\n'
}

function printInteractiveHelp(tui) {
  const c = tui.cAnswer
  const section = (title) => tui.line('\n' + c.bold(title))
  const row = (cmd, desc) => tui.line('  ' + c.brand(cmd.padEnd(27)) + desc)
  tui.line(c.bold('Komutlar'))
  section('Sohbet ve oturumlar')
  row('/new, /clear', 'Yeni oturum başlat, geçmişi sıfırla')
  row('/sessions', 'Kayıtlı oturumları listele')
  row('/resume [no|id]', 'Oturumu sürdür (boş bırakırsan listeden seçersin)')
  row('/delete [no|id]', 'Kayıtlı oturumu sil')
  row('/rename <başlık>', 'Oturumu yeniden adlandır')
  row('/compact', 'Eski mesajları modelle özetle, bağlamı küçült')
  row('/export [dosya]', 'Sohbeti Markdown olarak kaydet')
  row('/todos', 'Görev planını göster')
  row('/init', 'Projeyi inceleyip AGENTS.md oluştur')
  section('Model, API ve ayarlar')
  row('/model [id]', 'Modeli göster / değiştir (boş bırakırsan listeden seçersin)')
  row('/models [filtre]', 'NVIDIA API üzerindeki erişilebilir modelleri listele')
  row('/key [anahtar]', 'Anahtarı göster / kaydet ve bağlantıyı test et')
  row('/test', 'API bağlantısını test et')
  row('/thinking [on|off]', 'Düşünme modunu aç/kapat')
  row('/set [ayar] [değer]', 'Ayar göster/değiştir (temperature, maxtokens, maxrounds, baseurl, reasoning, autoapprove, thinking)')
  row('/status', 'Oturum ve ayar özeti')
  section('Ajan')
  row('/tools', 'Araçları listele')
  row('/approvals [auto|ask]', 'Onay modunu göster/değiştir (bu oturum için)')
  row('/memory [list|add|remove]', 'Kalıcı belleği yönet')
  row('!komut', 'Kabukta doğrudan komut çalıştır (onay istenir)')
  row('/help', 'Bu yardımı göster')
  row('/exit, /quit', 'Çıkış')
  tui.line('')
  tui.line(c.dim('İpucu: Çok satırlı mesaj için satır sonuna \\ koyun. Yanıt sürerken Ctrl+C işlemi durdurur.'))
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(`Hata: ${err.message}`)
    process.exitCode = 1
    return
  }
  if (opts.help) {
    console.log(helpText())
    return
  }
  if (opts.version) {
    console.log(`AI Sohbet CLI ${VERSION}`)
    return
  }

  const interactive = opts.oneShot == null
  const printMode = !interactive
  const workspaceRoot = process.cwd()
  const cfg = loadConfig()
  if (opts.model) cfg.model = opts.model
  if (opts.baseUrl) cfg.baseUrl = opts.baseUrl
  if (opts.yolo) cfg.autoApprove = true

  const cliKey = opts.key ? String(opts.key).trim() : ''
  const envKey = String(process.env.NVIDIA_API_KEY || '').trim()
  const legacyKey = readLegacyKey()
  let apiKey = cliKey || envKey || cfg.apiKey || legacyKey
  let keyLabel = cliKey ? '--key' : envKey ? 'NVIDIA_API_KEY' : cfg.apiKey ? 'yapılandırma' : legacyKey ? 'cli/.key' : ''

  if (cliKey && opts.save) {
    try {
      saveConfig({ apiKey: cliKey })
      cfg.apiKey = cliKey
    } catch (err) {
      console.error(`Anahtar kaydedilemedi: ${err.message}`)
    }
  }

  const tui = createTui({ printMode, noColor: opts.noColor, cfg })

  if (printMode && !apiKey) {
    tui.error('NVIDIA API anahtarı bulunamadı.')
    tui.dim('Anahtar almak için: https://build.nvidia.com')
    tui.dim('Kullanım: node cli/chat.mjs --key nvapi-... --save veya NVIDIA_API_KEY ortam değişkeni.')
    process.exitCode = 1
    return
  }

  // ---------- girdi katmanı ----------
  let input = null
  if (!printMode) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: Boolean(process.stdin.isTTY),
      historySize: 1000,
      removeHistoryDuplicates: true,
    })
    input = createInput(rl)
  } else if (process.stdin.isTTY) {
    // Tek seferlik modda onay soruları stderr üzerinden sorulur (stdout temiz kalır)
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stderr,
      terminal: true,
      historySize: 100,
    })
    input = createInput(rl)
  }

  // ---------- oturum ----------
  let session = null
  let resumed = false
  if (interactive) {
    if (opts.resume || opts.continue) {
      const found = opts.resume ? findSession(opts.resume) : listSessions()[0]
      if (found) {
        session = found
        resumed = true
      } else {
        tui.warn(opts.resume ? `Oturum bulunamadı: ${opts.resume}` : 'Sürdürülecek kayıtlı oturum yok.')
      }
    }
    if (!session) session = newSession({ cwd: workspaceRoot, model: cfg.model })
  } else {
    session = newSession({ cwd: workspaceRoot, model: cfg.model })
    session.title = makeTitle(opts.oneShot)
  }

  // ---------- sinyal ve iptal ----------
  let activeController = null
  let lastSigint = 0

  function onSigint() {
    if (activeController) {
      if (!activeController.signal.aborted) {
        activeController.abort()
        input?.cancelPending()
        tui.warn('Durduruluyor… (işlem iptal ediliyor; komut çalışıyorsa bitmesi beklenecek)')
      }
      return
    }
    const now = Date.now()
    if (now - lastSigint < 1500) {
      cleanup()
      process.exit(130)
    }
    lastSigint = now
    input?.clearLine()
    tui.dim('Çıkmak için tekrar Ctrl+C veya /exit.')
  }

  function cleanup() {
    try {
      if (session) saveSessionFile(session)
    } catch {
      // yoksay
    }
    try {
      input?.close()
    } catch {
      // yoksay
    }
  }

  input?.onSigint(onSigint)

  function describeErr(err) {
    return sanitizeSecret(String(err?.message ?? err), apiKey)
  }

  function addUsage(u) {
    if (!u) return
    session.usage.promptTokens = (session.usage.promptTokens || 0) + (Number(u.promptTokens) || 0)
    session.usage.completionTokens = (session.usage.completionTokens || 0) + (Number(u.completionTokens) || 0)
  }

  async function approveTool(req) {
    if (cfg.autoApprove) return 'yes'
    if (!input) {
      tui.warn('Onay istenemedi (etkileşimsiz terminal); işlem reddedildi. Otomatik onay için --yolo kullanın.')
      return 'no'
    }
    tui.renderApproval(req)
    const ans = await input.ask(tui.cStatus.yellow('  Onaylıyor musun? ') + tui.cStatus.dim('[e]vet / [h]ayır / [t]ümü: '))
    if (ans === null) return 'no'
    if (ans === '__CANCEL__') return 'cancel'
    const a = ans.trim().toLowerCase()
    if (['e', 'evet', 'y', 'yes', 'onay', 'ok', 'devam'].includes(a)) return 'yes'
    if (['t', 'tümü', 'tumu', 'hepsi', 'hep', 'all', 'always', 'a'].includes(a)) {
      cfg.autoApprove = true
      tui.ok('Bu oturum boyunca onay sorulmayacak.')
      return 'yes'
    }
    return 'no'
  }

  async function runTurn(userText) {
    if (!apiKey) {
      tui.error('API anahtarı gerekli. /key nvapi-... ile anahtarınızı kaydedin veya NVIDIA_API_KEY ortam değişkenini ayarlayın.')
      return { ok: false }
    }
    if (session.title === 'Yeni oturum') session.title = makeTitle(userText)
    const snapshot = session.messages.length
    session.messages.push({ role: 'user', content: userText })
    session.model = cfg.model
    const controller = new AbortController()
    activeController = controller
    try {
      const res = await runAgent({
        cfg,
        apiKey,
        root: workspaceRoot,
        messages: session.messages,
        todos: session.todos,
        approve: approveTool,
        callbacks: tui.callbacks,
        signal: controller.signal,
        addUsage,
        saveSession: () => {
          session.model = cfg.model
          saveSessionFile(session)
        },
      })
      saveSessionFile(session)
      if (res?.aborted) tui.dim('Yanıt durduruldu; kısmi içerik korundu.')
      return { ok: true, aborted: Boolean(res?.aborted) }
    } catch (err) {
      // Başarısız tur geçmişte bozuk mesaj bırakmasın
      session.messages.length = snapshot
      saveSessionFile(session)
      tui.error(describeErr(err))
      return { ok: false }
    } finally {
      if (activeController === controller) activeController = null
    }
  }

  async function runDirectCommand(command) {
    const cmd = String(command ?? '').trim()
    if (!cmd) {
      tui.warn('Komut boş. Örnek: !node --version')
      return
    }
    const present = presentTool('run_command', { command: cmd }, workspaceRoot)
    if (!cfg.autoApprove) {
      if (!input) {
        tui.warn('Onay istenemedi; komut çalıştırılmadı.')
        return
      }
      tui.renderApproval({ tool: 'run_command', summary: '!' + present.summary, preview: [], mutating: true })
      const ans = await input.ask(tui.cStatus.yellow('  Komut çalıştırılsın mı? ') + tui.cStatus.dim('[e]vet / [h]ayır: '))
      if (ans === '__CANCEL__' || ans === null) return
      if (!/^(e|evet|y|yes|onay|ok)$/i.test(ans.trim())) {
        tui.dim('Komut iptal edildi.')
        return
      }
    }
    try {
      const out = await executeTool('run_command', { command: cmd }, { root: workspaceRoot })
      tui.raw(out)
    } catch (err) {
      tui.error(describeErr(err))
    }
  }

  // ---------- oturum listesi yardımcısı ----------
  let lastSessionList = []

  function printSessions() {
    lastSessionList = listSessions()
    if (lastSessionList.length === 0) {
      tui.dim('Kayıtlı oturum yok. Oturumlar sohbetten sonra otomatik kaydedilir.')
      return
    }
    tui.line(tui.cAnswer.dim(`Kayıtlı oturumlar (${lastSessionList.length}):`))
    lastSessionList.slice(0, 15).forEach((s, i) => {
      const mark = s.id === session.id ? tui.cAnswer.green('● ') : '  '
      const userCount = s.messages.filter((m) => m.role === 'user').length
      const title = truncate(s.title || 'Yeni oturum', 44)
      tui.line(
        `  ${String(i + 1).padStart(2)}) ${mark}${formatDate(s.updatedAt)}  ${title}  ` +
          tui.cAnswer.dim(`(${userCount} mesaj · ${s.id})`),
      )
    })
    if (lastSessionList.length > 15) tui.dim(`... ${lastSessionList.length - 15} oturum daha var. İlk 15 gösteriliyor.`)
    tui.dim('Sürdürmek için: /resume <no|id>   Silmek için: /delete <no|id>')
  }

  function resolveSessionRef(ref) {
    const q = String(ref || '').trim()
    if (!q) return null
    if (/^\d+$/.test(q)) {
      if (lastSessionList.length === 0) lastSessionList = listSessions()
      return lastSessionList[Number(q) - 1] || null
    }
    return findSession(q)
  }

  async function pickSessionRef(promptLabel) {
    if (!input) return null
    printSessions()
    if (lastSessionList.length === 0) return null
    const ans = await input.ask(tui.cAnswer.brand(promptLabel) + tui.cAnswer.dim(' (no veya id, boş = iptal): '))
    if (ans === null || ans === '__CANCEL__') return null
    return ans.trim() || null
  }

  // ---------- eğik çizgi komutları ----------
  const ALIASES = {
    '/yardim': '/help',
    '/yardım': '/help',
    '/h': '/help',
    '/?': '/help',
    '/quit': '/exit',
    '/q': '/exit',
    '/cikis': '/exit',
    '/çıkış': '/exit',
    '/new': '/clear',
    '/temizle': '/clear',
    '/yeni': '/clear',
    '/anahtar': '/key',
    '/durum': '/status',
    '/oturumlar': '/sessions',
    '/devam': '/resume',
    '/sil': '/delete',
    '/adlandir': '/rename',
    '/adlandır': '/rename',
    '/ozet': '/compact',
    '/özet': '/compact',
    '/disa-aktar': '/export',
    '/dışa-aktar': '/export',
    '/gorevler': '/todos',
    '/görevler': '/todos',
    '/araclar': '/tools',
    '/araçlar': '/tools',
    '/onay': '/approvals',
    '/dusunme': '/thinking',
    '/düşünme': '/thinking',
    '/ayar': '/set',
    '/bellek': '/memory',
  }

  async function handleCommand(trimmed) {
    const m = trimmed.match(/^(\S+)(?:\s+([\s\S]*))?$/)
    let cmd = m[1].toLowerCase()
    const rest = (m[2] ?? '').trim()
    cmd = ALIASES[cmd] ?? cmd

    switch (cmd) {
      case '/help':
        printInteractiveHelp(tui)
        return

      case '/exit':
        return { exit: true }

      case '/clear': {
        session = newSession({ cwd: workspaceRoot, model: cfg.model })
        tui.ok(`Yeni oturum başlatıldı: ${session.id}`)
        return
      }

      case '/model': {
        if (rest) {
          cfg.model = rest
          saveConfig({ model: rest })
          session.model = rest
          tui.ok(`Model değiştirildi: ${cfg.model}`)
          return
        }
        if (!input) return
        tui.line(tui.cAnswer.dim('Popüler modeller:'))
        POPULAR_MODELS.forEach((id, i) => {
          const current = id === cfg.model
          tui.line(`  ${String(i + 1).padStart(2)}) ${current ? tui.cAnswer.green('● ') : '  '}${id}${current ? tui.cAnswer.dim('  (şu anki)') : ''}`)
        })
        tui.dim('Diğer modeller için: /models [filtre]')
        const ans = await input.ask(tui.cAnswer.brand('Numara veya model id ') + tui.cAnswer.dim('(boş = iptal): '))
        if (ans === null || ans === '__CANCEL__') return
        const val = ans.trim()
        if (!val) return
        let nextId = val
        if (/^\d+$/.test(val)) {
          const idx = Number(val)
          if (idx >= 1 && idx <= POPULAR_MODELS.length) nextId = POPULAR_MODELS[idx - 1]
        }
        cfg.model = nextId
        saveConfig({ model: nextId })
        session.model = nextId
        tui.ok(`Model değiştirildi: ${nextId}`)
        return
      }

      case '/models': {
        if (!apiKey) {
          tui.error('API anahtarı gerekli. /key nvapi-... ile anahtarınızı kaydedin.')
          return
        }
        tui.dim('Modeller alınıyor…')
        try {
          let ids = await listModels({ ...cfg, apiKey })
          if (rest) {
            const q = rest.toLowerCase()
            ids = ids.filter((id) => id.toLowerCase().includes(q))
          }
          if (ids.length === 0) {
            tui.warn(rest ? `"${rest}" ile eşleşen model yok.` : 'Model listesi boş.')
            return
          }
          const maxShow = 120
          ids.slice(0, maxShow).forEach((id, i) => tui.line(`  ${String(i + 1).padStart(3)}) ${id}`))
          if (ids.length > maxShow) tui.dim(`... ${ids.length - maxShow} model daha var; /models <filtre> ile daraltın.`)
          tui.dim('Seçmek için: /model <id>')
        } catch (err) {
          tui.error(describeErr(err))
        }
        return
      }

      case '/key': {
        if (rest) {
          const next = rest.replace(/^["']|["']$/g, '').trim()
          if (!next) {
            tui.warn('Kullanım: /key nvapi-...')
            return
          }
          apiKey = next
          cfg.apiKey = next
          keyLabel = 'kaydedildi'
          try {
            saveConfig({ apiKey: next })
            tui.ok(`API anahtarı kaydedildi: ${CONFIG_FILE}`)
          } catch (err) {
            tui.warn(`Anahtar kaydedilemedi: ${err.message}`)
          }
          tui.dim('Bağlantı test ediliyor…')
          const test = await testConnection({ ...cfg, apiKey })
          if (test.ok) tui.ok(test.message)
          else tui.error(test.message)
          return
        }
        tui.line(tui.cAnswer.dim('Anahtar : ') + (apiKey ? tui.cAnswer.green(maskKey(apiKey)) + tui.cAnswer.dim(` (${keyLabel || 'kayıtlı'})`) : tui.cAnswer.yellow('yok')))
        tui.line(tui.cAnswer.dim('Kaynak  : ') + (keyLabel || 'yok'))
        tui.line(tui.cAnswer.dim('Değiştirmek için: ') + '/key nvapi-...')
        tui.line(tui.cAnswer.dim('Anahtar almak için: ') + 'https://build.nvidia.com')
        return
      }

      case '/test': {
        if (!apiKey) {
          tui.error('API anahtarı gerekli. /key nvapi-... ile anahtarınızı kaydedin.')
          return
        }
        tui.dim('Bağlantı test ediliyor…')
        const test = await testConnection({ ...cfg, apiKey })
        if (test.ok) tui.ok(test.message)
        else tui.error(test.message)
        return
      }

      case '/status': {
        const c = tui.cAnswer
        const row = (label, value) => tui.line(c.dim(label.padEnd(17)) + value)
        row('Oturum', `${session.id} · ${session.title}`)
        row('Model', c.bold(cfg.model))
        row('Adres', cfg.baseUrl)
        row('Sıcaklık', String(cfg.temperature))
        row('Max token', String(cfg.maxTokens))
        row('Düşünme', cfg.thinking ? 'açık' : 'kapalı')
        row('Onay modu', cfg.autoApprove ? c.yellow('otomatik (onay sorulmaz)') : 'sorulacak')
        row('Araç turu sınırı', String(cfg.maxRounds))
        row('Anahtar', apiKey ? `${maskKey(apiKey)} (${keyLabel || 'kayıtlı'})` : c.yellow('yok'))
        row('Klasör', workspaceRoot)
        const counts = { user: 0, assistant: 0, tool: 0 }
        for (const msg of session.messages) counts[msg.role] = (counts[msg.role] || 0) + 1
        row('Mesajlar', `kullanıcı ${counts.user} · asistan ${counts.assistant} · araç ${counts.tool}`)
        row('Token', `girdi ${session.usage.promptTokens || 0} · çıktı ${session.usage.completionTokens || 0}`)
        row('Bellek', `${cfg.memories.length} kayıt`)
        row('Oturum dosyası', path.join(SESSIONS_DIR, `${session.id}.json`))
        row('Yapılandırma', CONFIG_FILE)
        return
      }

      case '/sessions': {
        printSessions()
        return
      }

      case '/resume': {
        if (!input) return
        let ref = rest
        if (!ref) {
          ref = await pickSessionRef('Oturum no veya id:')
          if (!ref) return
        }
        const target = resolveSessionRef(ref)
        if (!target) {
          tui.warn(`Oturum bulunamadı: ${ref}`)
          return
        }
        session = target
        const userCount = session.messages.filter((m) => m.role === 'user').length
        tui.ok(`Oturum sürdürülüyor: ${session.title} · ${userCount} kullanıcı mesajı · ${session.id}`)
        if (session.todos?.length) tui.showTodos(session.todos)
        const lastAssistant = [...session.messages].reverse().find((m) => m.role === 'assistant' && m.content?.trim())
        if (lastAssistant) tui.dim(`Son yanıt: ${truncate(firstLine(lastAssistant.content, 200), 200)}`)
        return
      }

      case '/delete': {
        if (!input) return
        let ref = rest
        if (!ref) {
          ref = await pickSessionRef('Silinecek oturum no veya id:')
          if (!ref) return
        }
        const target = resolveSessionRef(ref)
        if (!target) {
          tui.warn(`Oturum bulunamadı: ${ref}`)
          return
        }
        const ans = await input.ask(
          tui.cAnswer.yellow(`"${truncate(target.title, 50)}" (${target.id}) silinsin mi? `) + tui.cAnswer.dim('(e/h): '),
        )
        if (ans === null || ans === '__CANCEL__' || !/^(e|evet|y|yes)$/i.test(ans.trim())) {
          tui.dim('Silme iptal edildi.')
          return
        }
        if (deleteSessionFile(target.id)) {
          tui.ok(`Oturum silindi: ${target.id}`)
          if (target.id === session.id) {
            session = newSession({ cwd: workspaceRoot, model: cfg.model })
            tui.dim(`Yeni oturum açıldı: ${session.id}`)
          }
        } else {
          tui.error('Oturum silinemedi.')
        }
        return
      }

      case '/rename': {
        if (!rest) {
          tui.warn('Kullanım: /rename <yeni başlık>')
          return
        }
        session.title = truncate(rest, 80)
        saveSessionFile(session)
        tui.ok(`Oturum adı: ${session.title}`)
        return
      }

      case '/compact': {
        if (!apiKey) {
          tui.error('API anahtarı gerekli. /key nvapi-... ile anahtarınızı kaydedin.')
          return
        }
        tui.dim('Konuşma özetleniyor… (bu sırada yanıt gelmez)')
        const controller = new AbortController()
        activeController = controller
        try {
          const res = await compactSession({ cfg, apiKey, session, signal: controller.signal })
          if (res.skipped) tui.warn(res.message)
          else {
            saveSessionFile(session)
            tui.ok(`Konuşma özetlendi: ${res.before} mesaj → ${res.after} mesaj. Bağlam küçültüldü.`)
          }
        } catch (err) {
          tui.error(describeErr(err))
        } finally {
          if (activeController === controller) activeController = null
        }
        return
      }

      case '/export': {
        let file = rest || `ai-sohbet-${session.id}.md`
        let abs = path.resolve(workspaceRoot, file)
        try {
          if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
            abs = path.join(abs, `ai-sohbet-${session.id}.md`)
          }
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.writeFileSync(abs, sessionToMarkdown(session, cfg), 'utf8')
          tui.ok(`Sohbet dışa aktarıldı: ${abs}`)
        } catch (err) {
          tui.error(`Dışa aktarma başarısız: ${err.message}`)
        }
        return
      }

      case '/todos': {
        tui.showTodos(session.todos)
        return
      }

      case '/init': {
        await runTurn(
          'Bu projeyi incele: README, paket/yapılandırma dosyaları, klasör yapısı ve betikler. Kök dizine AGENTS.md dosyası yaz. İçinde proje özeti, kullanılan teknolojiler, çalıştırma/derleme/test komutları ve dikkat edilmesi gereken kodlama kuralları kısa ve düzenli biçimde yer alsın. AGENTS.md zaten varsa önce oku ve gereksiz kısımları silmeden güncelle.',
        )
        return
      }

      case '/tools': {
        tui.line(tui.cAnswer.dim('Kullanılabilir araçlar:'))
        for (const t of TOOLS) {
          const name = t.function.name
          const info = TOOL_INFO[name]
          tui.line(
            `  ${tui.cAnswer.bold(name.padEnd(14))} ${info?.label || ''} ${tui.cAnswer.dim(info?.mutating ? '· onay ister' : '· otomatik')}`,
          )
        }
        return
      }

      case '/approvals': {
        const val = rest.toLowerCase()
        if (!val) {
          tui.line(`Onay modu: ${cfg.autoApprove ? tui.cAnswer.yellow('otomatik (onay sorulmaz)') : tui.cAnswer.green('sorulacak')}`)
          tui.dim('Değiştirmek için: /approvals auto veya /approvals ask')
          return
        }
        if (['auto', 'otomatik', 'on', 'ac', 'aç', 'acik', 'açık', 'evet'].includes(val)) {
          cfg.autoApprove = true
          tui.warn('Onay modu otomatik: dosya yazma ve komutlar sorulmadan çalışacak (bu oturum).')
        } else if (['ask', 'sor', 'sorulacak', 'off', 'kapat', 'kapali', 'kapalı', 'hayir', 'hayır'].includes(val)) {
          cfg.autoApprove = false
          tui.ok('Onay modu: sorulacak.')
        } else {
          tui.warn('Kullanım: /approvals [auto|ask]')
        }
        return
      }

      case '/thinking': {
        const val = rest.toLowerCase()
        if (!val) {
          tui.line(`Düşünme modu: ${cfg.thinking ? 'açık' : 'kapalı'}`)
          tui.dim('Değiştirmek için: /thinking on veya /thinking off')
          return
        }
        if (['on', 'ac', 'aç', 'acik', 'açık', 'evet', '1', 'true'].includes(val)) {
          cfg.thinking = true
          saveConfig({ thinking: true })
          tui.ok('Düşünme modu açıldı. Bazı modellerde yanıt için /set maxtokens 16384 gerekebilir.')
        } else if (['off', 'kapat', 'kapali', 'kapalı', 'hayir', 'hayır', '0', 'false'].includes(val)) {
          cfg.thinking = false
          saveConfig({ thinking: false })
          tui.ok('Düşünme modu kapatıldı.')
        } else {
          tui.warn('Kullanım: /thinking [on|off]')
        }
        return
      }

      case '/set': {
        const c = tui.cAnswer
        if (!rest) {
          tui.line(c.dim('Geçerli ayarlar:'))
          tui.line(`  temperature   ${cfg.temperature}`)
          tui.line(`  maxtokens     ${cfg.maxTokens}`)
          tui.line(`  maxrounds     ${cfg.maxRounds}`)
          tui.line(`  baseurl       ${cfg.baseUrl}`)
          tui.line(`  reasoning     ${cfg.showReasoning ? 'on' : 'off'}  ${c.dim('(düşünme metnini göster)')}`)
          tui.line(`  thinking      ${cfg.thinking ? 'on' : 'off'}  ${c.dim('(model düşünme modu)')}`)
          tui.line(`  autoapprove   ${cfg.autoApprove ? 'on' : 'off'}  ${c.dim('(bu oturum)')}`)
          tui.dim('Değiştirmek için: /set <ayar> <değer>   Örnek: /set maxtokens 16384')
          return
        }
        const sm = rest.match(/^(\S+)(?:\s+([\s\S]+))?$/)
        const key = sm[1].toLowerCase()
        const val = (sm[2] ?? '').trim()
        const toBool = (v) => {
          const l = String(v).trim().toLowerCase()
          if (['on', 'ac', 'aç', 'acik', 'açık', 'evet', '1', 'true', 'yes', 'aç'].includes(l)) return true
          if (['off', 'kapat', 'kapali', 'kapalı', 'hayir', 'hayır', '0', 'false', 'no'].includes(l)) return false
          return null
        }
        if (key === 'temperature') {
          const n = Number(val)
          if (!Number.isFinite(n) || n < 0 || n > 2) {
            tui.warn('temperature 0 ile 2 arasında bir sayı olmalı. Örnek: /set temperature 0.3')
            return
          }
          cfg.temperature = n
          saveConfig({ temperature: n })
          tui.ok(`temperature = ${n}`)
        } else if (['maxtokens', 'max_tokens', 'maxtoken'].includes(key)) {
          const n = Math.floor(Number(val))
          if (!Number.isFinite(n) || n < 256 || n > 65536) {
            tui.warn('maxtokens 256 ile 65536 arasında olmalı. Örnek: /set maxtokens 16384')
            return
          }
          cfg.maxTokens = n
          saveConfig({ maxTokens: n })
          tui.ok(`maxtokens = ${n}`)
        } else if (['maxrounds', 'max_rounds'].includes(key)) {
          const n = Math.floor(Number(val))
          if (!Number.isFinite(n) || n < 1 || n > 100) {
            tui.warn('maxrounds 1 ile 100 arasında olmalı. Örnek: /set maxrounds 40')
            return
          }
          cfg.maxRounds = n
          saveConfig({ maxRounds: n })
          tui.ok(`maxrounds = ${n}`)
        } else if (['baseurl', 'base_url', 'url'].includes(key)) {
          if (!/^https?:\/\/\S+$/i.test(val)) {
            tui.warn('baseurl http:// veya https:// ile başlamalı. Örnek: /set baseurl https://integrate.api.nvidia.com/v1')
            return
          }
          const clean = val.replace(/\/+$/, '')
          cfg.baseUrl = clean
          saveConfig({ baseUrl: clean })
          tui.ok(`baseurl = ${clean}`)
        } else if (['reasoning', 'showreasoning', 'show_reasoning'].includes(key)) {
          const b = toBool(val)
          if (b === null) {
            tui.warn('Kullanım: /set reasoning on|off')
            return
          }
          cfg.showReasoning = b
          saveConfig({ showReasoning: b })
          tui.ok(`reasoning = ${b ? 'on' : 'off'}`)
        } else if (['autoapprove', 'auto_approve'].includes(key)) {
          const b = toBool(val)
          if (b === null) {
            tui.warn('Kullanım: /set autoapprove on|off')
            return
          }
          cfg.autoApprove = b
          if (b) tui.warn('autoapprove = on: yazma ve komutlar sorulmadan çalışacak (bu oturum).')
          else tui.ok('autoapprove = off: işlemler için onay sorulacak.')
        } else if (key === 'thinking') {
          const b = toBool(val)
          if (b === null) {
            tui.warn('Kullanım: /set thinking on|off')
            return
          }
          cfg.thinking = b
          saveConfig({ thinking: b })
          tui.ok(`thinking = ${b ? 'on' : 'off'}`)
        } else {
          tui.warn(`Bilinmeyen ayar: ${key}. Geçerli ayarlar: temperature, maxtokens, maxrounds, baseurl, reasoning, autoapprove, thinking`)
        }
        return
      }

      case '/memory': {
        const sm = rest.match(/^(\S+)(?:\s+([\s\S]*))?$/)
        const action = sm ? sm[1].toLowerCase() : 'list'
        const arg = sm ? (sm[2] ?? '').trim() : ''
        if (['list', 'liste', 'goster', 'göster'].includes(action)) {
          if (cfg.memories.length === 0) {
            tui.dim('Kalıcı bellek boş. Eklemek için: /memory add <bilgi>')
            return
          }
          tui.line(tui.cAnswer.dim(`Kalıcı bellek (${cfg.memories.length}):`))
          cfg.memories.forEach((mem, i) => tui.line(`  ${String(i + 1).padStart(2)}) ${mem}`))
        } else if (['add', 'ekle'].includes(action)) {
          if (!arg) {
            tui.warn('Kullanım: /memory add <bilgi>')
            return
          }
          const mem = truncate(arg.replace(/\s+/g, ' ').trim(), 300)
          cfg.memories.push(mem)
          if (cfg.memories.length > 50) cfg.memories = cfg.memories.slice(-50)
          saveConfig({ memories: cfg.memories })
          tui.ok(`Belleğe eklendi: ${mem}`)
        } else if (['remove', 'sil', 'delete'].includes(action)) {
          if (['all', 'hepsi', 'tumu', 'tümü'].includes(arg.toLowerCase())) {
            cfg.memories = []
            saveConfig({ memories: [] })
            tui.ok('Tüm kalıcı bellek silindi.')
            return
          }
          const idx = Number(arg)
          if (!Number.isInteger(idx) || idx < 1 || idx > cfg.memories.length) {
            tui.warn('Kullanım: /memory remove <numara> veya /memory remove all')
            return
          }
          const [removed] = cfg.memories.splice(idx - 1, 1)
          saveConfig({ memories: cfg.memories })
          tui.ok(`Bellekten silindi: ${truncate(removed, 80)}`)
        } else {
          tui.warn('Kullanım: /memory [list | add <metin> | remove <no|all>]')
        }
        return
      }

      default: {
        tui.warn(`Bilinmeyen komut: ${cmd}. Komutlar için /help yazın.`)
      }
    }
  }

  // ---------- tek seferlik (print) mod ----------
  if (printMode) {
    const res = await runTurn(opts.oneShot)
    if (res.aborted) process.exitCode = 130
    else if (!res.ok) process.exitCode = 1
    input?.close()
    return
  }

  // ---------- etkileşimli mod ----------
  tui.banner({ root: workspaceRoot, apiKey, keyLabel, session, resumed })

  if (!apiKey) {
    while (!apiKey) {
      const entered = await input.ask(tui.cAnswer.yellow('NVIDIA API anahtarı ') + tui.cAnswer.dim('(nvapi-... · boş bırak = sonra /key ile gir): '))
      if (entered === null || entered === '__CANCEL__') break
      const val = entered.trim()
      if (!val) break
      // Anahtar isteminde komut yazılırsa komutu çalıştır (özellikle boru hattından gelen girdide)
      if (val.startsWith('/')) {
        const res = await handleCommand(val)
        if (res?.exit) {
          cleanup()
          return
        }
        tui.line()
        continue
      }
      if (val.length < 8) {
        tui.warn('Anahtar çok kısa görünüyor. Tekrar deneyin veya boş bırakın.')
        continue
      }
      apiKey = val
      cfg.apiKey = apiKey
      keyLabel = 'kaydedildi'
      try {
        saveConfig({ apiKey })
        tui.ok(`Anahtar kaydedildi: ${CONFIG_FILE}`)
      } catch (err) {
        tui.warn(`Anahtar kaydedilemedi: ${err.message}`)
      }
      tui.line()
    }
  }

  while (true) {
    let line = await input.ask(tui.prompt())
    if (line === null) break
    if (line === '__CANCEL__') continue
    let text = line.trim()
    if (!text) continue

    // satır sonu \ ile çok satırlı giriş
    while (text.endsWith('\\') && !text.endsWith('\\\\')) {
      text = text.slice(0, -1) + '\n'
      const cont = await input.ask(tui.contPrompt())
      if (cont === null || cont === '__CANCEL__') {
        text = ''
        break
      }
      text += cont
    }
    text = text.replace(/\s+$/, '')
    if (!text.trim()) continue

    if (text.startsWith('!')) {
      await runDirectCommand(text.slice(1))
      tui.line()
      continue
    }

    if (text.startsWith('/')) {
      const res = await handleCommand(text)
      if (res?.exit) break
      tui.line()
      continue
    }

    await runTurn(text)
  }

  cleanup()
  tui.line(tui.cStatus.dim('Görüşmek üzere.'))
}

main().catch((err) => {
  console.error(`Beklenmeyen hata: ${err?.stack ?? err}`)
  process.exitCode = 1
})
