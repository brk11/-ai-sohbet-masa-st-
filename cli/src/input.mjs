// readline üzerinde sıralı satır okuma; onay soruları ve ana istem aynı kuyruğu kullanır.

export function createInput(rl) {
  const queue = []
  const waiters = []
  let closed = false
  const output = rl.output

  rl.on('line', (line) => {
    if (waiters.length > 0) {
      const w = waiters.shift()
      // Etkileşimsiz boru hattında girilen satırı ekrana yansıt
      if (!rl.terminal) output.write(line + '\n')
      w(line)
    } else {
      queue.push(line)
    }
  })

  rl.on('close', () => {
    closed = true
    while (waiters.length > 0) {
      const w = waiters.shift()
      w(null)
    }
  })

  return {
    get closed() {
      return closed
    },
    hasPending() {
      return waiters.length > 0
    },
    /** İstem yazar ve bir satır okur. Kapanınca null döner. */
    ask(promptText) {
      // Boru hattından gelen satırlar, girdi kapansa bile sırayla işlenir.
      if (queue.length > 0) {
        const line = queue.shift()
        output.write(promptText + line + '\n')
        return Promise.resolve(line)
      }
      if (closed) return Promise.resolve(null)
      return new Promise((resolve) => {
        waiters.push(resolve)
        if (rl.terminal) {
          rl.setPrompt(promptText)
          rl.prompt()
        } else {
          output.write(promptText)
        }
      })
    },
    /** Bekleyen soruyu iptal sinyaliyle sonlandırır (Ctrl+C). */
    cancelPending() {
      if (waiters.length === 0) return false
      const w = waiters.shift()
      output.write('\n')
      w('__CANCEL__')
      return true
    },
    /** Kullanıcının yazdığı satırı temizler. */
    clearLine() {
      try {
        if (rl.terminal && rl.line && rl.line.length > 0) rl.write(null, { ctrl: true, name: 'u' })
      } catch {
        // yoksay
      }
    },
    onSigint(handler) {
      rl.on('SIGINT', handler)
    },
    close() {
      try {
        rl.close()
      } catch {
        // yoksay
      }
    },
  }
}
