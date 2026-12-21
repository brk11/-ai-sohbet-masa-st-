// Akış halinde gelen Markdown metnini satır satır renklendirir.

export class MarkdownStream {
  constructor(write, c) {
    this.write = write
    this.c = c
    this.buf = ''
    this.inCode = false
    this.codeLang = ''
  }

  push(delta) {
    if (!delta) return
    this.buf += delta
    let idx
    while ((idx = this.buf.indexOf('\n')) >= 0) {
      let line = this.buf.slice(0, idx)
      this.buf = this.buf.slice(idx + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      this.renderLine(line)
    }
  }

  end() {
    if (this.buf.length > 0) {
      let line = this.buf
      this.buf = ''
      if (line.endsWith('\r')) line = line.slice(0, -1)
      this.renderLine(line)
    }
    if (this.inCode) {
      this.write(this.c.dim('  ╰' + '─'.repeat(8)) + '\n')
      this.inCode = false
    }
  }

  renderLine(line) {
    const c = this.c
    const fence = line.match(/^\s*```\s*([\w.+#-]*)\s*$/)
    if (fence) {
      if (this.inCode) {
        this.write(c.dim('  ╰' + '─'.repeat(8)) + '\n')
        this.inCode = false
        this.codeLang = ''
      } else {
        this.inCode = true
        this.codeLang = fence[1] || ''
        this.write(c.dim('  ╭─ ') + c.brand(c.bold(this.codeLang || 'kod')) + '\n')
      }
      return
    }
    if (this.inCode) {
      this.write(c.dim('  │ ') + c.cyan(line) + '\n')
      return
    }
    if (!line.trim()) {
      this.write('\n')
      return
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      this.write(c.brand(c.bold(this.inline(heading[2]))) + '\n')
      return
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      this.write(c.dim('  ' + '─'.repeat(42)) + '\n')
      return
    }
    const quote = line.match(/^\s*>\s?(.*)$/)
    if (quote) {
      this.write(c.dim('  │ ') + this.inline(quote[1]) + '\n')
      return
    }
    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/)
    if (item) {
      const indent = item[1].replace(/\t/g, '  ')
      const marker = /^[-*+]$/.test(item[2]) ? '•' : item[2]
      this.write('  ' + indent + c.brand(marker) + ' ' + this.inline(item[3]) + '\n')
      return
    }
    if (/^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-')) {
      this.write(c.dim(line) + '\n')
      return
    }
    this.write(this.inline(line) + '\n')
  }

  inline(text) {
    const c = this.c
    const parts = String(text).split(/(`+[^`]*?`+)/g)
    return parts
      .map((part, i) => {
        if (i % 2 === 1) {
          const m = part.match(/^(`+)([\s\S]*?)\1$/)
          if (m) return c.cyan(m[2])
        }
        let s = part
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `${c.cyan(label)}${c.dim(` (${url})`)}`)
        s = s.replace(/\*\*([^*]+)\*\*/g, (_, t) => c.bold(t))
        s = s.replace(/__([^_]+)__/g, (_, t) => c.bold(t))
        s = s.replace(/~~([^~]+)~~/g, (_, t) => c.strike(t))
        s = s.replace(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, (_, t) => c.italic(t))
        s = s.replace(/(?<![\w])_([^_\n]+)_(?![\w])/g, (_, t) => c.italic(t))
        return s
      })
      .join('')
  }
}
