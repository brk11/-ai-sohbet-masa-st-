// Ajan araçları: dosya okuma/yazma/düzenleme, arama, komut çalıştırma, web, görev planı
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { stripAnsi, truncate, formatBytes } from './util.mjs'

const MAX_READ_CHARS = 100_000
const MAX_OUTPUT_CHARS = 40_000

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description:
        'Read a text file in the workspace and return numbered lines. Use offset (1-based line) and limit for large files.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path, relative to the workspace root' },
          offset: { type: 'integer', description: 'First line to read (1-based, default 1)' },
          limit: { type: 'integer', description: 'Number of lines to read (default 200, max 1000)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        'Create a new file or completely overwrite an existing file. Parent folders are created automatically. Requires user approval.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path, relative to the workspace root' },
          content: { type: 'string', description: 'Full new content of the file' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description:
        'Replace an exact string in an existing file. old_string must be unique unless replace_all is true. Requires user approval.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path, relative to the workspace root' },
          old_string: { type: 'string', description: 'Exact existing text to replace' },
          new_string: { type: 'string', description: 'Replacement text' },
          replace_all: { type: 'boolean', description: 'Replace every occurrence (default false)' },
        },
        required: ['path', 'old_string', 'new_string'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_dir',
      description: 'List files and folders in a directory.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Directory path (default: workspace root)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_files',
      description:
        'Search text files recursively with a regular expression. Skips node_modules, .git, dist, build, hidden folders and binary files.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Regular expression or plain text to search for' },
          path: { type: 'string', description: 'Directory to search (default: workspace root)' },
          include: { type: 'string', description: 'Optional glob filter for file names, e.g. "*.js" or "src/**/*.ts"' },
          case_sensitive: { type: 'boolean', description: 'Case sensitive search (default false)' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description:
        'Run a shell command in the workspace and return exit code, stdout and stderr. Requires user approval. Commands must not need interactive input.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to run' },
          timeout_ms: { type: 'integer', description: 'Timeout in milliseconds (default 120000, max 600000)' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch a web page or JSON endpoint and return readable text (max 20000 chars).',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'http:// or https:// URL' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'todo_write',
      description:
        'Create or update the task plan for the current job. Always send the full list. Use status pending, in_progress or completed. Keep one item in_progress while working.',
      parameters: {
        type: 'object',
        properties: {
          todos: {
            type: 'array',
            description: 'Full task list',
            items: {
              type: 'object',
              properties: {
                content: { type: 'string', description: 'Task description' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              },
              required: ['content', 'status'],
            },
          },
        },
        required: ['todos'],
      },
    },
  },
]

export const TOOL_INFO = {
  read_file: { label: 'Dosya oku', mutating: false },
  write_file: { label: 'Dosya yaz / üzerine yaz', mutating: true },
  edit_file: { label: 'Dosyada metin değiştir', mutating: true },
  list_dir: { label: 'Klasör listele', mutating: false },
  search_files: { label: 'Dosyalarda ara', mutating: false },
  run_command: { label: 'Terminal komutu çalıştır', mutating: true },
  fetch_url: { label: 'Web sayfası / JSON getir', mutating: false },
  todo_write: { label: 'Görev planını güncelle', mutating: false },
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'release',
  '.next',
  '.nuxt',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  '.idea',
  '.vscode',
  '.cache',
  '.turbo',
])

// ---------- yol güvenliği ----------

function resolveInRoot(root, input) {
  let raw = String(input ?? '.').trim()
  if (!raw) raw = '.'
  if (raw === '~') raw = os.homedir()
  else if (raw.startsWith('~/') || raw.startsWith('~\\')) raw = path.join(os.homedir(), raw.slice(2))
  const abs = path.resolve(root, raw)
  const rel = path.relative(root, abs)
  if (rel === '') return abs
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Çalışma alanı dışındaki yola erişim reddedildi: ${input}`)
  }
  return abs
}

function displayPath(root, input) {
  try {
    const abs = path.resolve(root, String(input ?? '.').trim() || '.')
    const rel = path.relative(root, abs)
    if (rel === '') return '.'
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/')
  } catch {
    // yoksay
  }
  return String(input ?? '.')
}

function capText(text, max) {
  const s = String(text ?? '')
  if (s.length <= max) return s
  return `${s.slice(0, max)}\n... (${s.length - max} karakter daha var, kesildi)`
}

// ---------- araç sunumu (onay ekranı için) ----------

function previewLines(text, prefix, maxLines = 12, maxCols = 160) {
  const lines = String(text ?? '').split(/\r?\n/)
  const shown = lines.slice(0, maxLines).map((l) => `${prefix} ${truncate(l, maxCols)}`)
  if (lines.length > maxLines) shown.push(`${prefix} … ${lines.length - maxLines} satır daha`)
  return shown
}

export function presentTool(name, args = {}, root = process.cwd()) {
  const info = TOOL_INFO[name] ?? { label: name, mutating: false }
  let summary = ''
  let preview = []
  let mutating = info.mutating

  switch (name) {
    case 'read_file': {
      const rel = displayPath(root, args.path)
      summary = rel + (args.offset ? ` · ${args.offset}. satırdan` : '') + (args.limit ? ` · ${args.limit} satır` : '')
      break
    }
    case 'write_file': {
      const rel = displayPath(root, args.path)
      const content = String(args.content ?? '')
      let existed = false
      try {
        existed = fs.statSync(resolveInRoot(root, args.path)).isFile()
      } catch {
        existed = false
      }
      const count = content.length === 0 ? 0 : content.split(/\r?\n/).length
      summary = `${rel} (${existed ? 'üzerine yazılacak' : 'yeni dosya'}, ${count} satır)`
      preview = previewLines(content, '+', 12)
      break
    }
    case 'edit_file': {
      const rel = displayPath(root, args.path)
      const oldStr = String(args.old_string ?? args.old ?? '')
      const newStr = String(args.new_string ?? args.new ?? '')
      summary = rel + (args.replace_all || args.all ? ' (tüm eşleşmeler)' : '')
      preview = [...previewLines(oldStr, '-', 10), ...previewLines(newStr, '+', 10)]
      break
    }
    case 'list_dir':
      summary = displayPath(root, args.path || '.')
      break
    case 'search_files':
      summary = `"${truncate(String(args.pattern ?? ''), 60)}" · ${displayPath(root, args.path || '.')}`
      break
    case 'run_command':
      summary = truncate(String(args.command ?? '').replace(/\s+/g, ' ').trim(), 160)
      if (args.timeout_ms) summary += ` (zaman aşımı ${Math.round(Number(args.timeout_ms) / 1000)} sn)`
      break
    case 'fetch_url':
      summary = truncate(String(args.url ?? ''), 160)
      break
    case 'todo_write': {
      const todos = Array.isArray(args.todos) ? args.todos : []
      const done = todos.filter((t) => t?.status === 'completed').length
      summary = `${done}/${todos.length} tamamlandı`
      break
    }
    default:
      summary = ''
  }

  // argümanları düzgün veremeyen model için yine onay gerektir
  if (!TOOL_INFO[name]) mutating = false
  return { summary, preview, mutating, label: info.label }
}

// ---------- araç uygulamaları ----------

function readFileTool(args, root) {
  if (!args.path) throw new Error('path gerekli.')
  const abs = resolveInRoot(root, args.path)
  const rel = displayPath(root, args.path)
  let st
  try {
    st = fs.statSync(abs)
  } catch {
    throw new Error(`Dosya bulunamadı: ${rel}`)
  }
  if (!st.isFile()) throw new Error(`Bu bir dosya değil: ${rel}`)
  if (st.size > 3 * 1024 * 1024) throw new Error(`Dosya çok büyük (${formatBytes(st.size)}): ${rel}. search_files kullanın.`)
  const buf = fs.readFileSync(abs)
  if (buf.includes(0)) throw new Error(`İkili (binary) dosya okunamaz: ${rel}`)
  const lines = buf.toString('utf8').split(/\r?\n/)
  const start = Math.max(1, Math.min(lines.length + 1, Math.floor(Number(args.offset ?? 1)) || 1))
  const count = Math.max(1, Math.min(1000, Math.floor(Number(args.limit ?? 200)) || 200))
  if (start > lines.length) {
    return `Dosya: ${rel} · toplam ${lines.length} satır. İstenen başlangıç satırı (${start}) dosya sonunun ötesinde.`
  }
  const end = Math.min(lines.length, start + count - 1)
  const width = String(end).length
  const numbered = lines
    .slice(start - 1, end)
    .map((l, i) => `${String(start + i).padStart(width)}│ ${l}`)
    .join('\n')
  return `Dosya: ${rel} · toplam ${lines.length} satır · gösterilen ${start}-${end}\n${capText(numbered, MAX_READ_CHARS)}`
}

function writeFileTool(args, root) {
  if (!args.path) throw new Error('path gerekli.')
  const abs = resolveInRoot(root, args.path)
  const rel = displayPath(root, args.path)
  const content = args.content == null ? '' : String(args.content)
  let existed = false
  try {
    const st = fs.statSync(abs)
    if (st.isDirectory()) throw new Error(`Hedef bir klasör: ${rel}`)
    existed = st.isFile()
  } catch (err) {
    if (err?.message?.startsWith('Hedef bir klasör')) throw err
    existed = false
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, content, 'utf8')
  const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length
  return `${existed ? 'Dosya güncellendi' : 'Dosya oluşturuldu'}: ${rel} (${lineCount} satır, ${Buffer.byteLength(content, 'utf8')} bayt).`
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let i = 0
  while ((i = haystack.indexOf(needle, i)) !== -1) {
    count++
    i += needle.length
  }
  return count
}

function editFileTool(args, root) {
  if (!args.path) throw new Error('path gerekli.')
  const abs = resolveInRoot(root, args.path)
  const rel = displayPath(root, args.path)
  let text
  try {
    text = fs.readFileSync(abs, 'utf8')
  } catch {
    throw new Error(`Dosya okunamadı: ${rel}`)
  }
  let find = String(args.old_string ?? args.old ?? '')
  let repl = String(args.new_string ?? args.new ?? '')
  const all = Boolean(args.replace_all ?? args.all)
  if (!find) throw new Error('old_string boş olamaz.')
  let count = countOccurrences(text, find)
  let keptCrlf = false
  if (count === 0 && text.includes('\r\n') && find.includes('\n')) {
    const findCrlf = find.replace(/\r?\n/g, '\r\n')
    if (countOccurrences(text, findCrlf) > 0) {
      find = findCrlf
      repl = repl.replace(/\r?\n/g, '\r\n')
      count = countOccurrences(text, find)
      keptCrlf = true
    }
  }
  if (count === 0) {
    throw new Error(`old_string dosyada bulunamadı: ${rel}. Dosyayı read_file ile okuyup metni birebir kopyalayın.`)
  }
  if (count > 1 && !all) {
    throw new Error(`old_string dosyada ${count} kez geçiyor: ${rel}. Daha uzun/benzersiz bir parça verin veya replace_all=true kullanın.`)
  }
  const next = all ? text.split(find).join(repl) : text.replace(find, () => repl)
  fs.writeFileSync(abs, next, 'utf8')
  return `Düzenlendi: ${rel} (${all ? count : 1} değişiklik${keptCrlf ? ', CRLF korundu' : ''}).`
}

function listDirTool(args, root) {
  const abs = resolveInRoot(root, args.path || '.')
  const rel = displayPath(root, args.path || '.')
  let entries
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true })
  } catch {
    throw new Error(`Klasör okunamadı: ${rel}`)
  }
  const sorted = entries.sort(
    (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
  )
  const shown = sorted.slice(0, 300).map((e) => {
    if (e.isDirectory()) return `[D] ${e.name}/`
    if (e.isSymbolicLink()) return `[L] ${e.name}`
    let size = ''
    try {
      size = ` (${formatBytes(fs.statSync(path.join(abs, e.name)).size)})`
    } catch {
      size = ''
    }
    return `[F] ${e.name}${size}`
  })
  const header = `Klasör: ${rel} · ${sorted.length} öğe${sorted.length > 300 ? ' (ilk 300 gösteriliyor)' : ''}`
  const text = [header, ...shown].join('\n')
  if (shown.length === 0) return `${header}\n(boş)`
  return capText(text, 15000)
}

function globToRegExp(glob) {
  const g = String(glob || '').trim()
  if (!g) return null
  const re = g
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '.')
  return new RegExp(`^${re}$`, process.platform === 'win32' ? 'i' : '')
}

function searchFilesTool(args, root) {
  const pattern = String(args.pattern ?? '')
  if (!pattern) throw new Error('pattern gerekli.')
  let re
  try {
    re = new RegExp(pattern, args.case_sensitive ? '' : 'i')
  } catch {
    re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), args.case_sensitive ? '' : 'i')
  }
  const includeRe = globToRegExp(args.include)
  const target = resolveInRoot(root, args.path || '.')
  const targetRel = displayPath(root, args.path || '.')
  let st
  try {
    st = fs.statSync(target)
  } catch {
    throw new Error(`Arama yolu bulunamadı: ${targetRel}`)
  }
  const MAX_HITS = 100
  const hits = []
  let truncated = false

  const searchFile = (full) => {
    if (hits.length >= MAX_HITS) {
      truncated = true
      return
    }
    let fst
    try {
      fst = fs.statSync(full)
    } catch {
      return
    }
    if (!fst.isFile() || fst.size > 1024 * 1024) return
    const rel = path.relative(root, full).split(path.sep).join('/')
    if (includeRe) {
      const base = path.basename(full)
      if (!includeRe.test(rel) && !includeRe.test(base)) return
    }
    let buf
    try {
      buf = fs.readFileSync(full)
    } catch {
      return
    }
    if (buf.includes(0)) return
    const lines = buf.toString('utf8').split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      if (hits.length >= MAX_HITS) {
        truncated = true
        return
      }
      if (re.test(lines[i])) hits.push(`${rel}:${i + 1}: ${truncate(lines[i].trim(), 240)}`)
    }
  }

  const walk = (dir, depth) => {
    if (hits.length >= MAX_HITS || depth > 20) {
      if (hits.length >= MAX_HITS) truncated = true
      return
    }
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (hits.length >= MAX_HITS) {
        truncated = true
        return
      }
      if (e.isSymbolicLink()) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue
        walk(full, depth + 1)
      } else if (e.isFile()) {
        searchFile(full)
      }
    }
  }

  if (st.isFile()) searchFile(target)
  else walk(target, 0)

  if (hits.length === 0) return `Eşleşme bulunamadı: "${pattern}" (${targetRel})`
  return `${hits.join('\n')}\n(${hits.length} eşleşme${truncated ? ', ilk 100 gösteriliyor' : ''})`
}

function getShell(command) {
  if (process.platform === 'win32') {
    for (const candidate of ['C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe']) {
      if (fs.existsSync(candidate)) return { bin: candidate, args: ['-lc', command] }
    }
    return { bin: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', command] }
  }
  return { bin: process.env.SHELL || '/bin/sh', args: ['-c', command] }
}

function runCommandTool(args, root) {
  return new Promise((resolve) => {
    const command = String(args.command ?? '').trim()
    if (!command) {
      resolve('Hata: komut boş.')
      return
    }
    const timeout = Math.max(1000, Math.min(600000, Math.floor(Number(args.timeout_ms ?? 120000)) || 120000))
    const shell = getShell(command)
    let child
    try {
      child = spawn(shell.bin, shell.args, {
        cwd: root,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', CI: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (err) {
      resolve(`Hata: komut başlatılamadı: ${err?.message ?? String(err)}`)
      return
    }
    const MAX_STREAM = 30_000
    let out = ''
    let err = ''
    let outTrunc = false
    let errTrunc = false
    let timedOut = false
    let settled = false
    let timer = null

    child.stdout.on('data', (d) => {
      if (out.length < MAX_STREAM) {
        out += d.toString('utf8')
        if (out.length > MAX_STREAM) {
          out = out.slice(0, MAX_STREAM)
          outTrunc = true
        }
      } else {
        outTrunc = true
      }
    })
    child.stderr.on('data', (d) => {
      if (err.length < MAX_STREAM) {
        err += d.toString('utf8')
        if (err.length > MAX_STREAM) {
          err = err.slice(0, MAX_STREAM)
          errTrunc = true
        }
      } else {
        errTrunc = true
      }
    })

    const finish = (code, spawnErrorMessage = '') => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (spawnErrorMessage) {
        resolve(`Hata: komut başlatılamadı: ${spawnErrorMessage}`)
        return
      }
      const cleanOut = stripAnsi(out).trimEnd()
      const cleanErr = stripAnsi(err).trimEnd()
      const parts = [`Çıkış kodu: ${code === null || code === undefined ? 'yok' : code}${timedOut ? ' (zaman aşımı)' : ''}`]
      if (cleanOut) parts.push(cleanOut + (outTrunc ? '\n... (çıktı kesildi)' : ''))
      if (cleanErr) parts.push('--- stderr ---\n' + cleanErr + (errTrunc ? '\n... (stderr kesildi)' : ''))
      if (parts.length === 1) parts.push('(çıktı yok)')
      resolve(truncate(parts.join('\n'), MAX_OUTPUT_CHARS, '\n... (çıktı kesildi)'))
    }

    timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill('SIGKILL')
      } catch {
        // yoksay
      }
      if (process.platform === 'win32' && child.pid) {
        try {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        } catch {
          // yoksay
        }
      }
      setTimeout(() => finish(null), 1500)
    }, timeout)

    child.on('error', (e) => finish(null, e.message))
    child.on('close', (code) => finish(code))
  })
}

function decodeEntities(text) {
  const named = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–',
    copy: '©', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', times: '×', middot: '·',
  }
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    const k = e.toLowerCase()
    if (k[0] === '#') {
      const code = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
      try {
        return String.fromCodePoint(code)
      } catch {
        return m
      }
    }
    return named[k] ?? m
  })
}

function htmlToText(html) {
  let s = String(html)
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  s = s.replace(/<(script|style|noscript|svg|template|head)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|pre|blockquote|table|ul|ol|dd|dt)>/gi, '\n')
  s = s.replace(/<[^>]+>/g, ' ')
  s = decodeEntities(s)
  s = s
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
  s = s.replace(/\n{3,}/g, '\n\n').trim()
  return s
}

async function fetchUrlTool(args) {
  let url
  try {
    url = new URL(String(args.url ?? '').trim())
  } catch {
    throw new Error('Geçersiz URL.')
  }
  if (!/^https?:$/i.test(url.protocol)) throw new Error('Yalnızca http:// ve https:// adresleri desteklenir.')
  let res
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AI-Sohbet-CLI/2.0)',
        Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.5',
      },
    })
  } catch (err) {
    throw new Error(err?.name === 'TimeoutError' ? 'İstek zaman aşımına uğradı.' : `İstek başarısız: ${err?.message ?? String(err)}`)
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim())
  const len = Number(res.headers.get('content-length') || 0)
  if (len > 3 * 1024 * 1024) throw new Error('Sayfa çok büyük (3 MB üzeri).')
  const ct = String(res.headers.get('content-type') || '').toLowerCase()
  let raw
  try {
    raw = await res.text()
  } catch (err) {
    throw new Error(`Yanıt okunamadı: ${err?.message ?? String(err)}`)
  }
  let text
  if (ct.includes('json')) {
    try {
      text = JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      text = raw
    }
  } else if (ct.includes('html') || /^\s*<!doctype html|<html/i.test(raw)) {
    text = htmlToText(raw)
  } else {
    text = raw
  }
  text = truncate(text, 20000, '\n... (içerik kesildi)')
  return `URL: ${res.url || url.href}\nHTTP: ${res.status}\n\n${text || '(boş içerik)'}`
}

function todoWriteTool(args, ctx) {
  if (!Array.isArray(args.todos)) throw new Error('todos bir dizi olmalı.')
  const allowed = new Set(['pending', 'in_progress', 'completed'])
  const todos = args.todos.slice(0, 40).map((t, i) => {
    const content = String(t?.content ?? t?.title ?? '').trim()
    if (!content) throw new Error(`todos[${i}].content boş olamaz.`)
    let status = String(t?.status ?? 'pending').trim().toLowerCase().replace(/[\s-]+/g, '_')
    if (['inprogress', 'devam', 'devam_ediyor', 'yapiliyor'].includes(status)) status = 'in_progress'
    if (['done', 'tamamlandi', 'tamamlandı', 'complete', 'finished'].includes(status)) status = 'completed'
    if (!allowed.has(status)) status = 'pending'
    return { content: truncate(content, 200), status }
  })
  if (todos.length === 0) throw new Error('todos en az bir görev içermeli.')
  if (Array.isArray(ctx.todos)) ctx.todos.splice(0, ctx.todos.length, ...todos)
  ctx.onTodos?.(todos)
  const done = todos.filter((t) => t.status === 'completed').length
  const lines = todos.map((t) => `${t.status === 'completed' ? '[x]' : t.status === 'in_progress' ? '[~]' : '[ ]'} ${t.content}`)
  return `Görev listesi güncellendi (${done}/${todos.length} tamamlandı):\n${lines.join('\n')}`
}

// ---------- araç yürütücü ----------

export async function executeTool(name, args = {}, ctx = {}) {
  const root = ctx.root || process.cwd()
  switch (name) {
    case 'read_file':
      return readFileTool(args, root)
    case 'write_file':
      return writeFileTool(args, root)
    case 'edit_file':
      return editFileTool(args, root)
    case 'list_dir':
      return listDirTool(args, root)
    case 'search_files':
      return searchFilesTool(args, root)
    case 'run_command':
      return await runCommandTool(args, root)
    case 'fetch_url':
      return await fetchUrlTool(args)
    case 'todo_write':
      return todoWriteTool(args, ctx)
    default:
      throw new Error(`Bilinmeyen araç: ${name}`)
  }
}
