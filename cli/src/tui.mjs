// Terminal çıktısı: renkler, markdown akışı, araç günlüğü, onay paneli
import { MarkdownStream } from './markdown.mjs'
import { firstLine, truncate } from './util.mjs'
import { maskKey } from './config.mjs'

function colorFor(stream, noColor) {
  if (noColor) return false
  if (process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0') return true
  if (process.env.NO_COLOR) return false
  return Boolean(stream?.isTTY)
}

export function makeAnsi(enabled) {
  const wrap = (open) => (text) => (enabled ? `\x1b[${open}m${text}\x1b[0m` : String(text))
  return {
    enabled,
    reset: enabled ? '\x1b[0m' : '',
    bold: wrap('1'),
    dim: wrap('2'),
    italic: wrap('3'),
    underline: wrap('4'),
    strike: wrap('9'),
    red: wrap('38;5;203'),
    green: wrap('38;5;114'),
    yellow: wrap('38;5;221'),
    blue: wrap('38;5;75'),
    magenta: wrap('38;5;213'),
    cyan: wrap('38;5;80'),
    gray: wrap('38;5;245'),
    brand: wrap('38;5;111'),
    accent: wrap('38;5;213'),
  }
}

export function createTui({ printMode = false, noColor = false, cfg }) {
  const answer = process.stdout
  const status = printMode ? process.stderr : process.stdout
  // Tek seferlik modda yanıt ham Markdown olarak stdout'a yazılır (boru hattına uygun).
  const plainAnswer = printMode
  const cAnswer = makeAnsi(colorFor(answer, noColor) && !plainAnswer)
  const cStatus = makeAnsi(colorFor(status, noColor))

  let md = null
  let bulletWritten = false
  let reasoningOpen = false

  function endReasoning() {
    if (reasoningOpen) {
      status.write('\n')
      reasoningOpen = false
    }
  }

  function ensureBullet() {
    if (bulletWritten) return
    endReasoning()
    answer.write(cAnswer.brand('● '))
    bulletWritten = true
    md = new MarkdownStream((chunk) => answer.write(chunk), cAnswer)
  }

  function resetRound() {
    md = null
    bulletWritten = false
    reasoningOpen = false
  }

  const callbacks = {
    onRoundStart() {
      resetRound()
      if (cfg.showReasoning) {
        reasoningOpen = true
        status.write(cStatus.dim('✻ Düşünüyor… '))
      }
    },
    onReasoning(delta) {
      if (!delta || bulletWritten || !cfg.showReasoning) return
      if (!reasoningOpen) {
        reasoningOpen = true
        status.write(cStatus.dim('✻ Düşünüyor… '))
      }
      status.write(cStatus.dim(String(delta).replace(/\r/g, '')))
    },
    onDelta(delta) {
      if (!delta) return
      if (plainAnswer) {
        bulletWritten = true
        answer.write(delta)
        return
      }
      ensureBullet()
      md.push(delta)
    },
    onRoundEnd() {
      if (md) {
        md.end()
        md = null
      }
      endReasoning()
      if (plainAnswer) {
        if (bulletWritten) answer.write('\n')
      } else if (bulletWritten) {
        answer.write('\n')
      }
      resetRound()
    },
    onToolStart(name, present) {
      endReasoning()
      const summary = present?.summary ? cStatus.dim(' · ' + present.summary) : ''
      status.write(cStatus.yellow('  ⚙ ') + cStatus.bold(name) + summary + '\n')
    },
    onToolResult(name, result, ok) {
      if (name === 'todo_write' && ok) return
      const text = firstLine(result, 160) || '(sonuç yok)'
      status.write('    ' + (ok ? cStatus.green('✓ ') : cStatus.red('✗ ')) + cStatus.dim(text) + '\n')
    },
    onTodos(todos) {
      showTodos(todos)
    },
    onRetry(attempt, max, message) {
      status.write(
        cStatus.yellow('  ⟳ ') +
          cStatus.dim(`Bağlantı sorunu: ${firstLine(message, 120)} — tekrar deneniyor (${attempt}/${max})…`) +
          '\n',
      )
    },
  }

  function showTodos(todos) {
    if (!Array.isArray(todos) || todos.length === 0) {
      line(cStatus.dim('  Görev planı: (boş)'))
      return
    }
    line(cStatus.dim('  Görev planı:'))
    for (const t of todos) {
      const content = truncate(String(t.content ?? ''), 160)
      if (t.status === 'completed') line(`    ${cStatus.green('☑')} ${cStatus.dim(content)}`)
      else if (t.status === 'in_progress') line(`    ${cStatus.yellow('◐')} ${content}`)
      else line(`    ${cStatus.gray('☐')} ${content}`)
    }
  }

  function line(text = '') {
    status.write(String(text) + '\n')
  }

  function raw(text = '') {
    answer.write(String(text) + (String(text).endsWith('\n') ? '' : '\n'))
  }

  function info(message, kind = 'info') {
    const prefix =
      kind === 'ok'
        ? cStatus.green('  ✓ ')
        : kind === 'warn'
          ? cStatus.yellow('  ! ')
          : kind === 'error'
            ? cStatus.red('  ✗ ')
            : kind === 'dim'
              ? cStatus.dim('  · ')
              : cStatus.brand('  ℹ ')
    const body =
      kind === 'error'
        ? cStatus.red(String(message))
        : kind === 'warn'
          ? cStatus.yellow(String(message))
          : kind === 'dim'
            ? cStatus.dim(String(message))
            : String(message)
    const lines = body.split(/\r?\n/)
    lines.forEach((l, i) => {
      status.write((i === 0 ? prefix : '    ') + l + '\n')
    })
  }

  function error(message) {
    info(message, 'error')
  }

  function renderApproval(req) {
    status.write('\n')
    status.write(
      cStatus.yellow('  ⚠ Onay gerekli') +
        cStatus.dim(' — ') +
        cStatus.bold(req.tool) +
        (req.summary ? cStatus.dim(' · ') + req.summary : '') +
        '\n',
    )
    const preview = Array.isArray(req.preview) ? req.preview : []
    const max = 26
    for (const p of preview.slice(0, max)) {
      const s = String(p)
      if (s.startsWith('+')) status.write('    ' + cStatus.green(s) + '\n')
      else if (s.startsWith('-')) status.write('    ' + cStatus.red(s) + '\n')
      else status.write('    ' + cStatus.dim(s) + '\n')
    }
    if (preview.length > max) status.write(cStatus.dim(`    … ${preview.length - max} satır daha\n`))
  }

  function banner({ root, apiKey, keyLabel, session, resumed }) {
    answer.write('\n')
    answer.write(cAnswer.brand('  ◆ ') + cAnswer.bold('AI SOHBET CLI') + cAnswer.dim('  ·  NVIDIA destekli terminal ajanı  ·  Freebuff benzeri') + '\n')
    answer.write(cAnswer.dim('  ' + '─'.repeat(64)) + '\n')
    answer.write(cAnswer.dim('  Model    : ') + cAnswer.bold(cfg.model) + '\n')
    answer.write(cAnswer.dim('  Klasör   : ') + root + '\n')
    answer.write(
      cAnswer.dim('  Anahtar  : ') +
        (apiKey ? cAnswer.green(maskKey(apiKey)) + cAnswer.dim(` (${keyLabel || 'kayıtlı'})`) : cAnswer.yellow('yok')) +
        '\n',
    )
    answer.write(cAnswer.dim('  Oturum   : ') + (session?.id || '-') + (resumed ? cAnswer.dim(' (sürdürülüyor)') : '') + '\n')
    answer.write(
      cAnswer.dim('  İpuçları : ') +
        '/help komutlar  ·  !komut doğrudan kabuk  ·  çoklu satır için satır sonuna \\  ·  /exit çıkış' +
        '\n',
    )
    if (session && Array.isArray(session.messages) && session.messages.length > 0) {
      answer.write(cAnswer.dim(`  Geçmiş  : ${session.messages.filter((m) => m.role === 'user').length} kullanıcı mesajı yüklendi`) + '\n')
    }
    if (!apiKey) {
      answer.write('\n')
      info('NVIDIA API anahtarı bulunamadı.', 'warn')
      info('1) https://build.nvidia.com adresinden ücretsiz bir API anahtarı alın (nvapi-...).', 'dim')
      info('2) Buraya /key nvapi-... yazın veya NVIDIA_API_KEY ortam değişkenini ayarlayın.', 'dim')
    }
    answer.write('\n')
  }

  return {
    printMode,
    answer,
    status,
    cAnswer,
    cStatus,
    callbacks,
    banner,
    renderApproval,
    showTodos,
    line,
    raw,
    info,
    error,
    ok: (m) => info(m, 'ok'),
    warn: (m) => info(m, 'warn'),
    dim: (m) => info(m, 'dim'),
    prompt: () => cAnswer.brand(cAnswer.bold('❯ ')),
    contPrompt: () => cAnswer.dim('  … '),
  }
}
