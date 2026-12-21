/** <think>...</think> bloklarını metinden temizler (başlık üretimi vb. için). */
export function stripThinkBlocks(text: string): string {
  let out = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  const open = out.indexOf('<think>')
  if (open >= 0) {
    const close = out.lastIndexOf('</think>')
    out = close > open ? out.slice(close + '</think>'.length) : out.slice(0, open)
  }
  return out.trim()
}
